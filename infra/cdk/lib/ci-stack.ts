import { Stack, StackProps, CfnOutput, Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { REPO } from './config';

// Shared by both stages: the image registry and the role GitHub Actions uses to push to it.
// GitHub authenticates with OIDC, so no AWS access key is ever stored in the repository.
export class CiStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps = {}) {
    super(scope, id, props);

    const repos = ['course-platform-api', 'course-platform-web'].map((name) => new ecr.Repository(this, name, {
      repositoryName: name,
      imageTagMutability: ecr.TagMutability.IMMUTABLE,   // a tag means one image, forever
      imageScanOnPush: true,
      encryption: ecr.RepositoryEncryption.KMS,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        { description: 'Drop untagged layers', tagStatus: ecr.TagStatus.UNTAGGED, maxImageAge: Duration.days(7), rulePriority: 1 },
        { description: 'Keep the last 100 builds', tagStatus: ecr.TagStatus.ANY, maxImageCount: 100, rulePriority: 2 },
      ],
    }));

    const github = new iam.OpenIdConnectProvider(this, 'GitHubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });

    // Only workflows running on main in this one repository can assume the role.
    const role = new iam.Role(this, 'GitHubPushRole', {
      roleName: 'github-actions-eks-gitops-platform',
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(github.openIdConnectProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': `repo:${REPO.owner}/${REPO.name}:ref:refs/heads/${REPO.branch}`,
        },
      }),
      description: 'GitHub Actions: push images to ECR',
    });
    repos.forEach((r) => r.grantPush(role));
    ecr.AuthorizationToken.grantRead(role);

    new CfnOutput(this, 'GitHubRoleArn', { value: role.roleArn, description: 'Set as the AWS_ROLE_ARN repository variable' });
    repos.forEach((r) => new CfnOutput(this, `${r.node.id}-uri`, { value: r.repositoryUri }));
  }
}
