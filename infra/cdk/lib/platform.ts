import { App, Environment } from 'aws-cdk-lib';
import { StageConfig } from './config';
import { NetworkStack } from './network-stack';
import { ClusterStack } from './cluster-stack';
import { DataStack } from './data-stack';
import { CiStack } from './ci-stack';
import { suppressReviewedFindings } from './nag';

export interface BuildOptions {
  readonly env?: Environment;
  readonly adminRoleArns?: string[];
}

// Separate stacks, so changing a database parameter never touches the cluster.
export function buildStage(app: App, config: StageConfig, opts: BuildOptions = {}) {
  const prefix = `Course-${config.stage}`;
  const network = new NetworkStack(app, `${prefix}-Network`, { env: opts.env, config });
  const cluster = new ClusterStack(app, `${prefix}-Cluster`, { env: opts.env, config, vpc: network.vpc, adminRoleArns: opts.adminRoleArns });
  const data = new DataStack(app, `${prefix}-Data`, {
    env: opts.env, config, vpc: network.vpc, clusterSecurityGroup: cluster.cluster.clusterSecurityGroup,
  });
  const ci = new CiStack(app, 'Course-Ci', { env: opts.env }); // one per account, whichever stage deploys it
  [network, cluster, data, ci].forEach(suppressReviewedFindings);
  return { network, cluster, data, ci };
}
