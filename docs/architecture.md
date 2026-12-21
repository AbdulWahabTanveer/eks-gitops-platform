# Architecture

## On AWS (one stage, e.g. nonprod)

```mermaid
flowchart TB
  subgraph AWS["AWS account · us-east-1"]
    subgraph VPC["VPC 10.20.0.0/16 · 3 AZs"]
      subgraph Public["public subnets"]
        ALB[ALB<br/>Auto Mode load balancing]
        NAT[NAT gateway]
      end
      subgraph Private["private subnets · /19 per AZ"]
        subgraph EKS["EKS 1.35 · Auto Mode"]
          Argo[Argo CD]
          ESO[External Secrets]
          Prom[kube-prometheus-stack]
          subgraph NS["course-dev / course-staging"]
            Web[web pods] --> Api[api pods]
            Mig[migrate Job]
          end
        end
        VPCE[VPC endpoints<br/>ECR · STS · Secrets Manager · S3]
      end
      subgraph Isolated["isolated subnets · no route out"]
        RDS[(RDS Postgres 17<br/>one per environment)]
      end
    end
    SM[Secrets Manager<br/>course/&lt;env&gt;/db]
    ECR[ECR · immutable tags]
    KMS[KMS keys]
  end
  User((Users)) --> ALB --> Web
  ALB -->|/api| Api
  Api --> RDS
  Mig --> RDS
  ESO -->|Pod Identity| SM
  Argo -->|pulls| GitHub[(GitHub repo)]
  GHA[GitHub Actions] -->|OIDC role| ECR
  GHA -->|commits image tag| GitHub
```

- **Network.** Nodes and pods run in private subnets; the databases are in isolated subnets with no internet route; only load balancers and NAT are public. VPC endpoints keep image pulls and secret reads off the NAT. Rejected traffic goes to flow logs.
- **Cluster.** EKS Auto Mode runs the nodes, VPC CNI, CoreDNS, EBS CSI and load balancing, so there is no node group or add-on version to babysit ([ADR 0003](adr/0003-eks-auto-mode.md)). Secrets are encrypted with a customer-managed KMS key. The API endpoint is private to the VPC plus a short list of admin CIDRs; people get in through EKS access entries tied to IAM roles.
- **Delivery.** Argo CD is the only thing that changes the cluster. CI never holds a kubeconfig.
- **Data.** One RDS instance per environment, so a dev migration cannot touch staging data. TLS is forced. Credentials live only in Secrets Manager.

## GitOps layout

```mermaid
flowchart LR
  Root[root Application<br/>gitops/clusters/&lt;cluster&gt;/apps] --> A1[argocd<br/>wave -10]
  Root --> A2[external-secrets / traefik<br/>wave -8 / -5]
  Root --> A3[monitoring<br/>wave -6 / -5]
  Root --> A4[cluster-config<br/>wave -7]
  Root --> AS[ApplicationSet course-platform<br/>wave 10]
  AS --> D[course-dev]
  AS --> S[course-staging]
  AS --> P[course-prod]
```

Each environment Application renders `charts/course-platform` with three layers of values:

1. `charts/course-platform/values.yaml`: safe production defaults.
2. `gitops/envs/<env>/values.yaml`: what differs per environment (image tag, replicas, autoscaling). CI and promotion PRs edit only this.
3. `gitops/clusters/<cluster>/values/<env>.yaml`: what differs per cluster (ALB or Traefik, RDS or in-cluster Postgres, host names).

Inside one environment, sync waves order the rollout: the ExternalSecret (-2), the database (-1, dev only), the migration Job (0), then the Deployments (1). If the migration fails, the sync stops and the old pods keep serving.

## Inside a release

```mermaid
sequenceDiagram
  participant Git
  participant Argo as Argo CD
  participant Job as migrate Job
  participant New as new api pod
  participant Old as old api pod
  Git->>Argo: image tag changed
  Argo->>Job: run migrations (wave 0)
  Job-->>Argo: Completed
  Argo->>New: start (maxSurge 1, maxUnavailable 0)
  New-->>Argo: /readyz OK
  Argo->>Old: SIGTERM
  Old->>Old: fail /readyz, drain 5s, finish requests, close pool
```

## The live demo

The public demo runs the same chart and the same GitOps flow on a single-node k3s cluster on a shared VPS ([ADR 0005](adr/0005-live-demo-on-k3s.md)). Traefik replaces the ALB, in-cluster Postgres replaces RDS, and the host's nginx terminates TLS.
