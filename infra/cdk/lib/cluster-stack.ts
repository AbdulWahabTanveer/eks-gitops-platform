import { Stack, StackProps, CfnOutput, Duration, RemovalPolicy, ArnFormat } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as eks from 'aws-cdk-lib/aws-eks-v2';
import { CfnPodIdentityAssociation } from 'aws-cdk-lib/aws-eks';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { KubectlV35Layer } from '@aws-cdk/lambda-layer-kubectl-v35';
import { Construct } from 'constructs';
import { StageConfig, REPO, ARGOCD_CHART_VERSION } from './config';

export interface ClusterStackProps extends StackProps {
  readonly config: StageConfig;
  readonly vpc: ec2.IVpc;
  /** IAM role ARNs given cluster-admin through EKS access entries (e.g. your SSO admin role). */
  readonly adminRoleArns?: string[];
}

export class ClusterStack extends Stack {
  readonly cluster: eks.Cluster;

  constructor(scope: Construct, id: string, props: ClusterStackProps) {
    super(scope, id, props);
    const { config, vpc } = props;

    // Kubernetes Secrets are envelope-encrypted with a key we own and rotate.
    const secretsKey = new kms.Key(this, 'SecretsKey', {
      description: `EKS secrets encryption (${config.stage})`,
      enableKeyRotation: true,
      removalPolicy: config.stage === 'prod' ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });

    this.cluster = new eks.Cluster(this, 'Cluster', {
      clusterName: `course-${config.stage}`,
      version: eks.KubernetesVersion.V1_35,
      vpc,
      vpcSubnets: [{ subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS }],
      // EKS Auto Mode: AWS runs the nodes (Karpenter-based), the VPC CNI, CoreDNS, kube-proxy, EBS CSI
      // and the load balancer controller. See docs/adr/0003-eks-auto-mode.md for the trade-offs.
      defaultCapacityType: eks.DefaultCapacityType.AUTOMODE,
      compute: { nodePools: ['system', 'general-purpose'] },
      // Nodes talk to the API privately; people reach it only from the listed CIDRs.
      endpointAccess: eks.EndpointAccess.PUBLIC_AND_PRIVATE.onlyFrom(...config.adminCidrs),
      secretsEncryptionKey: secretsKey,
      clusterLogging: [
        eks.ClusterLoggingTypes.API, eks.ClusterLoggingTypes.AUDIT, eks.ClusterLoggingTypes.AUTHENTICATOR,
        eks.ClusterLoggingTypes.CONTROLLER_MANAGER, eks.ClusterLoggingTypes.SCHEDULER,
      ],
      // Whoever runs `cdk deploy` should not silently become cluster-admin forever.
      bootstrapClusterCreatorAdminPermissions: false,
      kubectlProviderOptions: { kubectlLayer: new KubectlV35Layer(this, 'KubectlLayer') },
      tags: { stage: config.stage, 'managed-by': 'aws-cdk' },
    });

    for (const [i, arn] of (props.adminRoleArns ?? []).entries()) {
      this.cluster.grantAccess(`Admin${i}`, arn, [
        eks.AccessPolicy.fromAccessPolicyName('AmazonEKSClusterAdminPolicy', { accessScopeType: eks.AccessScopeType.CLUSTER }),
      ]);
    }

    // External Secrets Operator reads only this stage's database secrets, through EKS Pod Identity
    // (no long-lived keys, no IRSA annotations to keep in sync).
    const esoRole = new iam.Role(this, 'ExternalSecretsRole', {
      assumedBy: new iam.ServicePrincipal('pods.eks.amazonaws.com').withSessionTags(),
      description: 'External Secrets Operator: read course database secrets',
    });
    esoRole.addToPolicy(new iam.PolicyStatement({
      actions: ['secretsmanager:GetSecretValue', 'secretsmanager:DescribeSecret'],
      resources: config.environments.map((env) => Stack.of(this).formatArn({
        service: 'secretsmanager', resource: 'secret', resourceName: `course/${env}/*`, arnFormat: ArnFormat.COLON_RESOURCE_NAME,
      })),
    }));
    new CfnPodIdentityAssociation(this, 'ExternalSecretsIdentity', {
      clusterName: this.cluster.clusterName,
      namespace: 'external-secrets',
      serviceAccount: 'external-secrets',
      roleArn: esoRole.roleArn,
    });

    // Argo CD is the only thing installed imperatively. From here on, Git is the source of truth:
    // the root Application points at gitops/clusters/eks-<stage>/apps, which also manages Argo CD itself.
    const argocd = this.cluster.addHelmChart('ArgoCd', {
      chart: 'argo-cd',
      repository: 'https://argoproj.github.io/argo-helm',
      version: ARGOCD_CHART_VERSION,
      release: 'argocd',
      namespace: 'argocd',
      createNamespace: true,
      wait: true,
      timeout: Duration.minutes(10),
      values: { dex: { enabled: false }, configs: { params: { 'server.insecure': true } } },
    });
    const root = this.cluster.addManifest('RootApplication', {
      apiVersion: 'argoproj.io/v1alpha1',
      kind: 'Application',
      metadata: { name: 'root', namespace: 'argocd', finalizers: ['resources-finalizer.argocd.argoproj.io'] },
      spec: {
        project: 'default',
        source: { repoURL: `https://github.com/${REPO.owner}/${REPO.name}.git`, targetRevision: REPO.branch, path: `gitops/clusters/eks-${config.stage}/apps` },
        destination: { server: 'https://kubernetes.default.svc', namespace: 'argocd' },
        syncPolicy: { automated: { prune: true, selfHeal: true } },
      },
    });
    root.node.addDependency(argocd);

    new CfnOutput(this, 'ClusterName', { value: this.cluster.clusterName });
    new CfnOutput(this, 'KubeconfigCommand', { value: `aws eks update-kubeconfig --name ${this.cluster.clusterName} --region ${this.region}` });
    new CfnOutput(this, 'ExternalSecretsRoleArn', { value: esoRole.roleArn });
  }
}
