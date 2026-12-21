import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { STAGES, StageName } from '../lib/config';
import { buildStage } from '../lib/platform';

const env = { account: '111111111111', region: 'us-east-1' };
const synth = (stage: StageName) => {
  const app = new App({ context: { 'availability-zones:account=111111111111:region=us-east-1': ['us-east-1a', 'us-east-1b', 'us-east-1c'] } });
  const s = buildStage(app, STAGES[stage], { env, adminRoleArns: ['arn:aws:iam::111111111111:role/Admin'] });
  return {
    network: Template.fromStack(s.network), cluster: Template.fromStack(s.cluster),
    data: Template.fromStack(s.data), ci: Template.fromStack(s.ci!),
  };
};

describe.each(['nonprod', 'prod'] as StageName[])('%s', (stage) => {
  const t = synth(stage);
  const cfg = STAGES[stage];

  test('VPC spans three AZs with public, private and isolated tiers', () => {
    t.network.resourceCountIs('AWS::EC2::Subnet', 9);
    t.network.resourceCountIs('AWS::EC2::NatGateway', cfg.natGateways);
    t.network.hasResourceProperties('AWS::EC2::FlowLog', { TrafficType: 'REJECT' });
  });

  test('EKS: Auto Mode, encrypted secrets, full control-plane logging, restricted public endpoint', () => {
    t.cluster.hasResourceProperties('AWS::EKS::Cluster', {
      Version: '1.35',
      ComputeConfig: { Enabled: true, NodePools: ['system', 'general-purpose'] },
      EncryptionConfig: [Match.objectLike({ Resources: ['secrets'] })],
      ResourcesVpcConfig: Match.objectLike({ EndpointPrivateAccess: true, PublicAccessCidrs: cfg.adminCidrs }),
      AccessConfig: Match.objectLike({ BootstrapClusterCreatorAdminPermissions: false }),
    });
    expect(cfg.adminCidrs).not.toContain('0.0.0.0/0');
    const cluster = Object.values(t.cluster.findResources('AWS::EKS::Cluster'))[0];
    const logged = cluster.Properties.Logging.ClusterLogging.EnabledTypes.map((x: { Type: string }) => x.Type).sort();
    expect(logged).toEqual(['api', 'audit', 'authenticator', 'controllerManager', 'scheduler']);
  });

  test('admins come in through access entries, not the aws-auth ConfigMap', () => {
    t.cluster.hasResourceProperties('AWS::EKS::AccessEntry', { PrincipalArn: 'arn:aws:iam::111111111111:role/Admin' });
    expect(JSON.stringify(t.cluster.findResources('AWS::EKS::AccessEntry'))).toContain('AmazonEKSClusterAdminPolicy');
    t.cluster.resourceCountIs('AWS::EKS::AccessEntry', 2); // the admin role, and the kubectl provider that bootstraps Argo CD
  });

  test('External Secrets can read only this stage\'s database secrets, via Pod Identity', () => {
    t.cluster.hasResourceProperties('AWS::EKS::PodIdentityAssociation', { Namespace: 'external-secrets', ServiceAccount: 'external-secrets' });
    const policies = t.cluster.findResources('AWS::IAM::Policy');
    const eso = Object.entries(policies).find(([k]) => k.startsWith('ExternalSecretsRole'))![1];
    const resources = JSON.stringify(eso.Properties.PolicyDocument.Statement[0].Resource);
    for (const env of cfg.environments) expect(resources).toContain(`secret:course/${env}/*`);
    for (const other of ['dev', 'staging', 'prod'].filter((e) => !cfg.environments.includes(e))) expect(resources).not.toContain(`course/${other}/`);
  });

  test('Argo CD is bootstrapped and pointed at this stage\'s GitOps folder', () => {
    t.cluster.hasResourceProperties('Custom::AWSCDK-EKS-HelmChart', { Chart: 'argo-cd', Namespace: 'argocd' });
    const manifest = JSON.stringify(t.cluster.findResources('Custom::AWSCDK-EKS-KubernetesResource'));
    expect(manifest).toContain(`gitops/clusters/eks-${stage}/apps`);
  });

  test('one private, encrypted Postgres per environment, reachable from the cluster only', () => {
    t.data.resourceCountIs('AWS::RDS::DBInstance', cfg.environments.length);
    t.data.hasResourceProperties('AWS::RDS::DBInstance', {
      PubliclyAccessible: false, StorageEncrypted: true, MultiAZ: cfg.db.multiAz,
      DeletionProtection: cfg.db.deletionProtection, BackupRetentionPeriod: cfg.db.backupRetentionDays,
    });
    t.data.hasResourceProperties('AWS::RDS::DBParameterGroup', { Parameters: Match.objectLike({ 'rds.force_ssl': '1' }) });
    t.data.hasResourceProperties('AWS::EC2::SecurityGroupIngress', { FromPort: 5432, ToPort: 5432, SourceSecurityGroupId: Match.anyValue() });
    for (const env of cfg.environments) t.data.hasResourceProperties('AWS::SecretsManager::Secret', { Name: `course/${env}/db` });
    t.data.resourceCountIs('AWS::SecretsManager::RotationSchedule', cfg.environments.length);
  });

  test('ECR tags are immutable and scanned; GitHub can push only from main of this repo', () => {
    t.ci.allResourcesProperties('AWS::ECR::Repository', { ImageTagMutability: 'IMMUTABLE', ImageScanningConfiguration: { ScanOnPush: true } });
    t.ci.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: { Statement: [Match.objectLike({
        Condition: { StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': 'repo:AbdulWahabTanveer/eks-gitops-platform:ref:refs/heads/main',
        } },
      })] },
    });
  });
});

test('prod is stricter than nonprod', () => {
  expect(STAGES.prod.db.multiAz).toBe(true);
  expect(STAGES.prod.db.deletionProtection).toBe(true);
  expect(STAGES.prod.natGateways).toBe(STAGES.prod.availabilityZones.length);
  expect(STAGES.prod.db.backupRetentionDays).toBeGreaterThan(STAGES.nonprod.db.backupRetentionDays);
});
