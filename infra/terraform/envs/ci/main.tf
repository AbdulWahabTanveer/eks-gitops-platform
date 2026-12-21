terraform {
  required_version = ">= 1.11"
  backend "s3" {
    key          = "eks-gitops-platform/ci.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.75" }
  }
}

provider "aws" {
  region = "us-east-1"
}

module "ci" {
  source = "../../modules/ci"
}

output "ci" {
  value = module.ci
}
