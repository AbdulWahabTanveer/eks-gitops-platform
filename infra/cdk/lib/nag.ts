import { Stack, Validations } from 'aws-cdk-lib';
import { IConstruct } from 'constructs';

// Every cdk-nag finding we accept, with the reason. Anything not listed here fails the synth.
type Ack = { id: string; reason: string };

const AWS_SERVICE_ROLES: Ack[] = [
  'service-role/AWSLambdaBasicExecutionRole', 'service-role/AWSLambdaVPCAccessExecutionRole',
  'service-role/AmazonRDSEnhancedMonitoringRole', 'AmazonEC2ContainerRegistryReadOnly',
  'AmazonEKSClusterPolicy', 'AmazonEKSComputePolicy', 'AmazonEKSBlockStoragePolicy',
  'AmazonEKSLoadBalancingPolicy', 'AmazonEKSNetworkingPolicy', 'AmazonEKSWorkerNodePolicy',
].map((p) => ({
  id: `AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/${p}]`,
  reason: 'AWS-maintained service policy that EKS Auto Mode, RDS monitoring or CDK custom resources require; AWS keeps it current with the service.',
}));

function acknowledge(scope: IConstruct, acks: Ack[]) {
  for (const a of acks) Validations.of(scope).acknowledge(a);
}

export function suppressReviewedFindings(stack: Stack) {
  const prod = stack.stackName.includes('-prod-');
  acknowledge(stack, [
    ...AWS_SERVICE_ROLES,
    { id: 'AwsSolutions-IAM4', reason: 'The kubectl provider role conditionally attaches the ECR Public read-only policy to pull the kubectl image (CDK-managed).' },
    { id: 'AwsSolutions-L1', reason: 'CDK-managed custom resource and rotation functions; the runtime is pinned by aws-cdk-lib and moves with library upgrades (Dependabot).' },
    { id: 'AwsSolutions-EC23', reason: 'Interface endpoint security groups allow 443 from the VPC CIDR only; cdk-nag cannot resolve the CIDR token at synth time.' },
    { id: 'AwsSolutions-RDS11', reason: 'The default Postgres port is kept: the database is in isolated subnets and reachable from the cluster security group only, so a non-standard port adds no protection.' },
    { id: 'AwsSolutions-SMG4', reason: 'Rotation is configured (every 30 days) by addRotationSingleUser.' },
  ]);
  if (!prod) acknowledge(stack, [
    { id: 'AwsSolutions-RDS3', reason: 'Single-AZ outside prod to keep dev and staging cheap; prod is Multi-AZ (asserted in test/platform.test.ts).' },
    { id: 'AwsSolutions-RDS10', reason: 'Deletion protection is off outside prod so short-lived environments can be torn down; prod has it on (asserted in tests).' },
  ]);
  if (stack.stackName.endsWith('-Cluster')) acknowledge(stack, [
    { id: 'AwsSolutions-IAM5', reason: 'Secrets Manager adds a random suffix to secret ARNs, so course/<env>/* is the narrowest match; the kubectl provider wildcard is CDK-managed and scoped to its own handler.' },
  ]);
  if (stack.stackName === 'Course-Ci') acknowledge(stack, [
    { id: 'AwsSolutions-IAM5[Resource::*]', reason: 'ecr:GetAuthorizationToken does not support resource-level permissions; push rights are scoped to the two repositories.' },
  ]);
}
