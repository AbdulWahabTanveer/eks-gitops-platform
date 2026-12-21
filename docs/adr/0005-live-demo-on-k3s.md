# 5. The public demo runs on k3s, not EKS

**Status:** accepted

## Context

A demo that people can open at any time has to run all the time. Two EKS clusters with RDS and NAT gateways cost several hundred dollars a month to stay idle.

## Decision

Run the same chart, the same GitOps layout and the same CI/CD on a single-node k3s cluster on a VPS that already hosts other services. What differs is confined to `gitops/clusters/live` and `platform/live`:

| EKS | Live demo |
|---|---|
| ALB (Auto Mode) | Traefik on a localhost NodePort behind the host's nginx |
| RDS + External Secrets | In-cluster Postgres, secret generated on the server |
| kube-prometheus-stack | Prometheus and Grafana charts, annotation-based scraping |
| Private Argo CD | Read-only anonymous Argo CD, so anyone can look |

Because the box is shared, the cluster is fenced in: k3s's own load balancer and ingress are off, NodePorts listen on 127.0.0.1 only, the API and kubelet ports are firewalled, and the kubelet reserves memory for the host so the cluster cannot starve the other services.

## Consequences

The AWS code is proven by CI (CDK assertions and cdk-nag, Terraform validate, tflint and checkov) rather than by an always-on deployment. It can be deployed to a real account with the commands in the README.
