import { Stack, StackProps, CfnOutput, Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as rds from 'aws-cdk-lib/aws-rds';
import { Construct } from 'constructs';
import { StageConfig } from './config';

export interface DataStackProps extends StackProps {
  readonly config: StageConfig;
  readonly vpc: ec2.IVpc;
  readonly clusterSecurityGroup: ec2.ISecurityGroup;
}

// One instance per environment, so a dev migration can't touch staging's data.
export class DataStack extends Stack {
  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, props);
    const { config, vpc } = props;
    const prod = config.stage === 'prod';

    const sg = new ec2.SecurityGroup(this, 'DbSecurityGroup', { vpc, description: 'Postgres, reachable from EKS only', allowAllOutbound: false });
    sg.addIngressRule(props.clusterSecurityGroup, ec2.Port.tcp(5432), 'EKS pods and nodes');

    const parameters = new rds.ParameterGroup(this, 'Params', {
      engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_17 }),
      parameters: { 'rds.force_ssl': '1', log_min_duration_statement: '500', 'pg_stat_statements.track': 'top' },
    });

    for (const env of config.environments) {
      const db = new rds.DatabaseInstance(this, `Db-${env}`, {
        engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_17 }),
        instanceType: new ec2.InstanceType(config.db.instanceType),
        vpc,
        vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
        securityGroups: [sg],
        databaseName: 'courses',
        credentials: rds.Credentials.fromGeneratedSecret('courses', { secretName: `course/${env}/db` }),
        parameterGroup: parameters,
        multiAz: config.db.multiAz,
        allocatedStorage: config.db.allocatedStorageGb,
        maxAllocatedStorage: config.db.allocatedStorageGb * 4,
        storageType: rds.StorageType.GP3,
        storageEncrypted: true,
        publiclyAccessible: false,
        iamAuthentication: true,
        backupRetention: Duration.days(config.db.backupRetentionDays),
        deletionProtection: config.db.deletionProtection,
        removalPolicy: prod ? RemovalPolicy.SNAPSHOT : RemovalPolicy.DESTROY,
        enablePerformanceInsights: true,
        monitoringInterval: Duration.seconds(60),
        autoMinorVersionUpgrade: true,
        cloudwatchLogsExports: ['postgresql', 'upgrade'],
        caCertificate: rds.CaCertificate.RDS_CA_RSA2048_G1,
      });
      // The pods read the password at start, so they need a restart after this fires (docs/runbooks/rotate-database-password.md).
      db.addRotationSingleUser({ automaticallyAfter: Duration.days(30) });
      new CfnOutput(this, `SecretName-${env}`, { value: `course/${env}/db` });
    }
  }
}
