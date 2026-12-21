terraform {
  required_version = ">= 1.11"

  # State in S3 with native lockfiles (Terraform 1.10+), no DynamoDB table needed.
  # terraform init -backend-config="bucket=<your-state-bucket>"
  backend "s3" {
    key          = "eks-gitops-platform/prod.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.75" }
    helm   = { source = "hashicorp/helm", version = "~> 3.3" }
    random = { source = "hashicorp/random", version = "~> 3.7" }
  }
}

provider "aws" {
  region = "us-east-1"
  default_tags { tags = { project = "eks-gitops-platform", stage = "prod" } }
}

provider "helm" {
  kubernetes = {
    host                   = module.platform.cluster_endpoint
    cluster_ca_certificate = base64decode(module.platform.cluster_certificate_authority_data)
    exec = {
      api_version = "client.authentication.k8s.io/v1beta1"
      command     = "aws"
      args        = ["eks", "get-token", "--cluster-name", module.platform.cluster_name]
    }
  }
}

variable "admin_cidrs" {
  description = "Your office or VPN range for the Kubernetes API"
  type        = list(string)
}

variable "admin_role_arns" {
  type    = list(string)
  default = []
}

module "platform" {
  source = "../../modules/platform"

  stage              = "prod"
  environments       = ["prod"]
  vpc_cidr           = "10.30.0.0/16"
  single_nat_gateway = false
  admin_cidrs        = var.admin_cidrs
  admin_role_arns    = var.admin_role_arns
  db                 = { instance_class = "db.t4g.medium", multi_az = true, allocated_storage = 50, backup_retention_period = 30, deletion_protection = true }
}

output "platform" {
  value = module.platform
}
