# Contributing

Thanks for taking a look. Small, focused pull requests are easiest to review.

1. Open an issue first for anything larger than a fix, so we can agree on the approach.
2. Run the checks CI runs: `make test validate tf-validate`.
3. Keep the two infrastructure implementations equivalent: a change in `infra/cdk` needs the matching change in `infra/terraform`, or a note in the PR saying why not.
4. Use [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`, `deploy(<env>):` is reserved for the release bot).
5. A decision that changes how the platform works gets an ADR in `docs/adr/`.
