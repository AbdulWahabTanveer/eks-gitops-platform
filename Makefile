# Everything CI does, runnable locally. Needs Docker; kind, kubectl and helm for the kind-* targets; yq for validate.
CLUSTER ?= egp
NS      ?= course-local
TAG     ?= local
IMG     := ghcr.io/abdulwahabtanveer/course-platform
TF_IMG  := hashicorp/terraform:1.17.3

.PHONY: test validate tf-validate images kind-up kind-open kind-down

test:
	cd app/api && npm ci && npm test
	cd infra/cdk && npm ci && npm test

validate:
	scripts/validate.sh
	scripts/validate-addons.sh

tf-validate:
	docker run --rm -v "$(CURDIR)/infra/terraform:/tf" -w /tf $(TF_IMG) fmt -check -recursive
	for env in ci nonprod prod; do \
	  docker run --rm -v "$(CURDIR)/infra/terraform:/tf" -w /tf/envs/$$env $(TF_IMG) init -backend=false -input=false >/dev/null && \
	  docker run --rm -v "$(CURDIR)/infra/terraform:/tf" -w /tf/envs/$$env $(TF_IMG) validate || exit 1; \
	done

images:
	docker build -t $(IMG)-api:$(TAG) --build-arg APP_VERSION=$(TAG) app/api
	docker build -t $(IMG)-web:$(TAG) --build-arg APP_VERSION=$(TAG) app/web

kind-up: images
	kind get clusters | grep -qx $(CLUSTER) || kind create cluster --name $(CLUSTER) --wait 120s
	kind load docker-image --name $(CLUSTER) $(IMG)-api:$(TAG) $(IMG)-web:$(TAG)
	kubectl get ns $(NS) >/dev/null 2>&1 || kubectl create ns $(NS)
	kubectl -n $(NS) get secret course-db >/dev/null 2>&1 || kubectl -n $(NS) create secret generic course-db \
	  --from-literal=PGHOST=course-course-platform-postgres --from-literal=PGPORT=5432 \
	  --from-literal=PGDATABASE=courses --from-literal=PGUSER=courses --from-literal=PGPASSWORD=$$(openssl rand -hex 16)
	helm upgrade --install course charts/course-platform -n $(NS) -f gitops/envs/dev/values.yaml \
	  --set image.tag=$(TAG) --set postgres.enabled=true --set ingress.enabled=false --wait --timeout 5m
	helm test course -n $(NS)

kind-open:
	kubectl -n $(NS) port-forward svc/course-course-platform-web 8080:80

kind-down:
	kind delete cluster --name $(CLUSTER)
