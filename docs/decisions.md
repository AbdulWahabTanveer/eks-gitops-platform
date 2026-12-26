# Decisions

## Argo CD pulls, CI doesn't push

A pipeline that runs `helm upgrade` is less to set up, and for one app on one cluster I'd probably still do that. The price is cluster credentials sitting in CI and no reliable answer to "what should be running in prod?".

With Argo CD the answer is in Git. Drift gets corrected, which also means a `kubectl edit` during an incident is undone within a minute. That surprises people the first time. The other cost is one more critical thing to run and upgrade; here it upgrades itself from Git too.

Flux would have done the job. I picked Argo CD for the UI, because you can open it and see what's going on.

## CDK and Terraform for the same platform

Nobody should keep both in real life. I did it to compare them on the same VPC, cluster and databases, and because teams already have one or the other.

CDK gave me better tests: `infra/cdk/test` checks things like "prod is Multi-AZ" and "External Secrets can read only its own environment's secrets". Terraform handled the database password better. It's generated as an ephemeral value and written with write-only arguments, so it never lands in state. The two rotate passwords differently because of that.

## EKS Auto Mode

AWS runs the nodes, the CNI, CoreDNS, storage and the load balancer controller. That takes away most of the add-on upgrades that come with every Kubernetes version. You pay a fee on top of EC2 and lose control over the node image. I'd use managed node groups with Karpenter for GPU nodes, custom AMIs, or a large steady cluster where the fee adds up. Nothing in `gitops/` would change apart from the ingress class and the network policy switch.

## The live demo on k3s

My estimate for AWS at list price is about $400 a month for nonprod and $600 for prod, before traffic. The NAT gateways and interface endpoints are a third of that. So it runs on a server that already had other things on it.

That's why the cluster is boxed in: k3s doesn't touch ports 80 and 443, NodePorts only listen on 127.0.0.1 behind the host's nginx, and the kubelet keeps memory back for everything that isn't Kubernetes. Traefik stands in for the ALB and Postgres runs in the cluster in place of RDS.

What this doesn't prove is the AWS half. CI runs the CDK assertions, cdk-nag, `terraform validate`, tflint and checkov, and that's as far as it goes.

## Sync waves need healthy resources

Argo CD waits for everything in a wave to be healthy before it starts the next one. I got caught by that twice while bringing the live cluster up. An Ingress behind a NodePort never gets an address, so it never turns healthy; Traefik now reports the public host name, and the Ingress goes after the pods. An autoscaler created before its Deployment is unhealthy too, so those moved to the last wave.
