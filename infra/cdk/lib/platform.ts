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
  readonly withCi?: boolean;
}

// Network → Cluster → Data, plus the shared CI stack. Separate stacks keep the blast radius of a
// change small: a database parameter tweak never touches the cluster stack.
export function buildStage(app: App, config: StageConfig, opts: BuildOptions = {}) {
  const prefix = `Course-${config.stage}`;
  const network = new NetworkStack(app, `${prefix}-Network`, { env: opts.env, config });
  const cluster = new ClusterStack(app, `${prefix}-Cluster`, { env: opts.env, config, vpc: network.vpc, adminRoleArns: opts.adminRoleArns });
  const data = new DataStack(app, `${prefix}-Data`, {
    env: opts.env, config, vpc: network.vpc, clusterSecurityGroup: cluster.cluster.clusterSecurityGroup,
  });
  const ci = opts.withCi !== false ? new CiStack(app, 'Course-Ci', { env: opts.env }) : undefined;
  [network, cluster, data, ...(ci ? [ci] : [])].forEach(suppressReviewedFindings);
  return { network, cluster, data, ci };
}
