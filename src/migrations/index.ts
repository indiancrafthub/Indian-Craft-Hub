import * as migration_20261209_030743_initial from './20261209_030743_initial';
import * as migration_20261209_035905_drop_payload_local_auth from './20261209_035905_drop_payload_local_auth';
import * as migration_20261209_035930_auth_roles from './20261209_035930_auth_roles';
import * as migration_20261209_040000_auth_tables from './20261209_040000_auth_tables';
import * as migration_20261209_045716_brand_settings from './20261209_045716_brand_settings';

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
    name: '20261209_045716_brand_settings'
  },
];
