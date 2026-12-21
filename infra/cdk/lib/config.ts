// One place for everything that differs between the two AWS stages.
// nonprod runs the dev and staging namespaces; prod runs alone in its own account or VPC.

export type StageName = 'nonprod' | 'prod';

export interface StageConfig {
  readonly stage: StageName;
  readonly environments: string[];   // namespaces Argo CD deploys into (gitops/clusters/eks-<stage>)
  readonly vpcCidr: string;
  readonly availabilityZones: string[]; // fixed, so synth never needs an AWS lookup
  readonly natGateways: number;      // 1 saves money outside prod; prod gets one per AZ
  readonly db: {
    readonly instanceType: string;
    readonly multiAz: boolean;
    readonly allocatedStorageGb: number;
    readonly backupRetentionDays: number;
    readonly deletionProtection: boolean;
  };
  // CIDRs allowed to reach the public Kubernetes API endpoint. Never 0.0.0.0/0 in prod.
  readonly adminCidrs: string[];
}

export const STAGES: Record<StageName, StageConfig> = {
  nonprod: {
    stage: 'nonprod',
    environments: ['dev', 'staging'],
    vpcCidr: '10.20.0.0/16',
    availabilityZones: ['us-east-1a', 'us-east-1b', 'us-east-1c'],
    natGateways: 1,
    db: { instanceType: 't4g.micro', multiAz: false, allocatedStorageGb: 20, backupRetentionDays: 7, deletionProtection: false },
    adminCidrs: ['203.0.113.0/24'],   // replace with your office or VPN range (cdk -c adminCidrs=...)
  },
  prod: {
    stage: 'prod',
    environments: ['prod'],
    vpcCidr: '10.30.0.0/16',
    availabilityZones: ['us-east-1a', 'us-east-1b', 'us-east-1c'],
    natGateways: 3,
    db: { instanceType: 't4g.medium', multiAz: true, allocatedStorageGb: 50, backupRetentionDays: 30, deletionProtection: true },
    adminCidrs: ['203.0.113.0/24'],
  },
};

export interface RepoConfig {
  readonly owner: string;
  readonly name: string;
  readonly branch: string;
}

export const REPO: RepoConfig = { owner: 'AbdulWahabTanveer', name: 'eks-gitops-platform', branch: 'main' };

export const KUBERNETES_VERSION = '1.35';
export const ARGOCD_CHART_VERSION = '10.20.12';
