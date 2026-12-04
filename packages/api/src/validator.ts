import { createRegistry } from "@bufbuild/protobuf";
import { createValidator } from "@bufbuild/protovalidate";
import { file_app_resources_v1_variables } from "@console/connectors/gen/app/resources/v1/variables_pb";
import { file_common_cost_v1_cost } from "@console/connectors/gen/common/cost/v1/cost_pb";
import { file_common_environment_v1_environment } from "@console/connectors/gen/common/environment/v1/environment_pb";
import { file_console_v1_console } from "@console/connectors/gen/console/v1/console_pb";
import { file_console_v1_deployment } from "@console/connectors/gen/console/v1/deployment_pb";
import { file_console_v1_endpoint } from "@console/connectors/gen/console/v1/endpoint_pb";
import { file_console_v1_job } from "@console/connectors/gen/console/v1/job_pb";
import { file_console_v1_pricing } from "@console/connectors/gen/console/v1/pricing_pb";
import { file_console_v1_project } from "@console/connectors/gen/console/v1/project_pb";
import { file_console_v1_target } from "@console/connectors/gen/console/v1/target_pb";
import { file_runner_v1_runner } from "@console/connectors/gen/runner/v1/runner_pb";

export const validator = createValidator({
  registry: createRegistry(
    file_app_resources_v1_variables,
    file_console_v1_deployment,
    file_console_v1_project,
    file_console_v1_endpoint,
    file_console_v1_console,
    file_console_v1_job,
    file_console_v1_pricing,
    file_console_v1_target,
    file_common_cost_v1_cost,
    file_common_environment_v1_environment,
    file_runner_v1_runner,
  ),
});
