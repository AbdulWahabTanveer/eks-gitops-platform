export type StageName = 'nonprod' | 'prod';

export interface StageConfig {
  readonly stage: StageName;
  readonly environments: string[];   // namespaces Argo CD deploys into (gitops/clusters/eks-<stage>)
  readonly vpcCidr: string;
  readonly availabilityZones: string[]; // fixed, so synth never needs an AWS lookup
  readonly natGateways: number;
  readonly db: {
    readonly instanceType: string;
    readonly multiAz: boolean;
    readonly allocatedStorageGb: number;
    readonly backupRetentionDays: number;
    readonly deletionProtection: boolean;
  };
  // Who can reach the public Kubernetes API endpoint.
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

export const REPO = { owner: 'AbdulWahabTanveer', name: 'eks-gitops-platform', branch: 'main' };
export const ARGOCD_CHART_VERSION = '10.20.12';
