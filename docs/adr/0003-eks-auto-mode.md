# 3. EKS Auto Mode instead of managed node groups

**Status:** accepted

## Context

Running EKS well used to mean owning node groups or Karpenter, the VPC CNI, CoreDNS, kube-proxy and EBS CSI add-on versions, and the AWS Load Balancer Controller with its IAM role. That is ongoing work every Kubernetes upgrade.

## Decision

Use EKS Auto Mode with the `system` and `general-purpose` node pools. AWS manages node provisioning (Karpenter-based), patching and replacement, networking, storage and load balancing. Ingresses use the built-in `alb` IngressClass (`platform/eks/cluster-config`).

## Consequences

- Fewer moving parts to upgrade and patch; nodes are replaced regularly, which also keeps them current.
- Auto Mode adds a management fee on top of EC2 (see `docs/cost.md`).
- Less control over node AMIs and some add-on settings. Where that matters (GPU nodes, custom AMIs, specific CNI features), switch `compute` to managed node groups plus Karpenter; the GitOps layer does not change.
- NetworkPolicy enforcement is turned on through the `amazon-vpc-cni` ConfigMap, as the EKS user guide describes for Auto Mode.
