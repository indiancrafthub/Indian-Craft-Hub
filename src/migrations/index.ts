import * as migration_20261209_030743_initial from './20261209_030743_initial';
import * as migration_20261209_035905_drop_payload_local_auth from './20261209_035905_drop_payload_local_auth';
import * as migration_20261209_035930_auth_roles from './20261209_035930_auth_roles';
import * as migration_20261209_040000_auth_tables from './20261209_040000_auth_tables';
import * as migration_20261209_045716_brand_settings from './20261209_045716_brand_settings';
import * as migration_20261209_054216_general_settings from './20261209_054216_general_settings';
import * as migration_20261209_060000_registration_business_name from './20261209_060000_registration_business_name';
import * as migration_20261209_083414_menus from './20261209_083414_menus';
import * as migration_20261209_091754_forms_module from './20261209_091754_forms_module';
import * as migration_20261209_091800_forms_data_tables from './20261209_091800_forms_data_tables';
import * as migration_20261209_102730_pages_workspace from './20261209_102730_pages_workspace';
import * as migration_20261209_102800_pages_indexnow from './20261209_102800_pages_indexnow';
import * as migration_20261209_130830_seo_social_schema from './20261209_130830_seo_social_schema';
import * as migration_20261209_130900_seo_defaults_data from './20261209_130900_seo_defaults_data';
import * as migration_20261209_131910_analytics_settings from './20261209_131910_analytics_settings';
import * as migration_20261209_133833_perf_settings from './20261209_133833_perf_settings';
import * as migration_20261209_140000_analytics from './20261209_140000_analytics';
import * as migration_20261209_140048_ai_settings from './20261209_140048_ai_settings';
import * as migration_20261209_150000_perf_runs from './20261209_150000_perf_runs';
import * as migration_20261209_170000_logo_sizes from './20261209_170000_logo_sizes';
import * as migration_20261209_160000_ai from './20261209_160000_ai';

export const migrations = [
  {
    up: migration_20261209_030743_initial.up,
    down: migration_20261209_030743_initial.down,
    name: '20261209_030743_initial',
  },
  {
    up: migration_20261209_035905_drop_payload_local_auth.up,
    down: migration_20261209_035905_drop_payload_local_auth.down,
    name: '20261209_035905_drop_payload_local_auth',
  },
  {
    up: migration_20261209_035930_auth_roles.up,
    down: migration_20261209_035930_auth_roles.down,
    name: '20261209_035930_auth_roles',
  },
  {
    up: migration_20261209_040000_auth_tables.up,
    down: migration_20261209_040000_auth_tables.down,
    name: '20261209_040000_auth_tables',
  },
  {
    up: migration_20261209_045716_brand_settings.up,
    down: migration_20261209_045716_brand_settings.down,
    name: '20261209_045716_brand_settings',
  },
  {
    up: migration_20261209_054216_general_settings.up,
    down: migration_20261209_054216_general_settings.down,
    name: '20261209_054216_general_settings',
  },
  {
    up: migration_20261209_060000_registration_business_name.up,
    down: migration_20261209_060000_registration_business_name.down,
    name: '20261209_060000_registration_business_name',
  },
  {
    up: migration_20261209_083414_menus.up,
    down: migration_20261209_083414_menus.down,
    name: '20261209_083414_menus',
  },
  {
    up: migration_20261209_091754_forms_module.up,
    down: migration_20261209_091754_forms_module.down,
    name: '20261209_091754_forms_module',
  },
  {
    up: migration_20261209_091800_forms_data_tables.up,
    down: migration_20261209_091800_forms_data_tables.down,
    name: '20261209_091800_forms_data_tables',
  },
  {
    up: migration_20261209_102730_pages_workspace.up,
    down: migration_20261209_102730_pages_workspace.down,
    name: '20261209_102730_pages_workspace',
  },
  {
    up: migration_20261209_102800_pages_indexnow.up,
    down: migration_20261209_102800_pages_indexnow.down,
    name: '20261209_102800_pages_indexnow',
  },
  {
    up: migration_20261209_130830_seo_social_schema.up,
    down: migration_20261209_130830_seo_social_schema.down,
    name: '20261209_130830_seo_social_schema',
  },
  {
    up: migration_20261209_130900_seo_defaults_data.up,
    down: migration_20261209_130900_seo_defaults_data.down,
    name: '20261209_130900_seo_defaults_data',
  },
  {
    up: migration_20261209_131910_analytics_settings.up,
    down: migration_20261209_131910_analytics_settings.down,
    name: '20261209_131910_analytics_settings',
  },
  {
    up: migration_20261209_133833_perf_settings.up,
    down: migration_20261209_133833_perf_settings.down,
    name: '20261209_133833_perf_settings',
  },
  {
    up: migration_20261209_140000_analytics.up,
    down: migration_20261209_140000_analytics.down,
    name: '20261209_140000_analytics',
  },
  {
    up: migration_20261209_140048_ai_settings.up,
    down: migration_20261209_140048_ai_settings.down,
    name: '20261209_140048_ai_settings',
  },
  {
    up: migration_20261209_150000_perf_runs.up,
    down: migration_20261209_150000_perf_runs.down,
    name: '20261209_150000_perf_runs',
  },
  {
    up: migration_20261209_160000_ai.up,
    down: migration_20261209_160000_ai.down,
    name: '20261209_160000_ai'
  },
  {
    up: migration_20261209_170000_logo_sizes.up,
    down: migration_20261209_170000_logo_sizes.down,
    name: '20261209_170000_logo_sizes',
  }
];
