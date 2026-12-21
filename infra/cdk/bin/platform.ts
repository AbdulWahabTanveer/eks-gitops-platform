#!/usr/bin/env node
import { App, Tags, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { STAGES, StageName } from '../lib/config';
import { buildStage } from '../lib/platform';

// cdk deploy --all -c stage=nonprod [-c adminRoleArns=arn:...,arn:...] [-c adminCidrs=1.2.3.4/32]
const app = new App();
const stage = (app.node.tryGetContext('stage') ?? 'nonprod') as StageName;
if (!STAGES[stage]) throw new Error(`Unknown stage "${stage}". Use nonprod or prod.`);

const csv = (key: string) => String(app.node.tryGetContext(key) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const adminCidrs = csv('adminCidrs');
const config = { ...STAGES[stage], ...(adminCidrs.length ? { adminCidrs } : {}) };

buildStage(app, config, {
  // -c account=... wins over the CLI's detected account, so CI can synth without AWS credentials.
  env: { account: app.node.tryGetContext('account') ?? process.env.CDK_DEFAULT_ACCOUNT, region: app.node.tryGetContext('region') ?? 'us-east-1' },
  adminRoleArns: csv('adminRoleArns'),
});

Tags.of(app).add('project', 'eks-gitops-platform');
Tags.of(app).add('stage', stage);
// AWS Solutions checks run on every synth; a finding fails the build unless it is suppressed with a reason.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));
