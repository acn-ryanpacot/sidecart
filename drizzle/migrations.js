// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_init.sql';
import m0001 from './0001_cute_punisher.sql';
import m0002 from './0002_pack_size.sql';
import m0003 from './0003_sync_columns.sql';
import m0004 from './0004_sync_triggers.sql';
import m0005 from './0005_run_started_by.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005
    }
  }
  