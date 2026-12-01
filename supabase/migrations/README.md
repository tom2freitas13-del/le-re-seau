# Migrations

Supabase applies these files to production on every push to `main`, so each
file name must be exactly the version and name recorded there.

- `001` to `073`: original numbering.
- Afterwards: 14-digit timestamps, i.e. the version given by production when the
  migration is applied. Rename a file applied by hand before pushing it.

The files from 074 to 087 were written with a number and renamed once applied;
some comments still use it:

| Number | Migration |
| --- | --- |
| 074 | `blocking_check_definer` |
| 075 | `protect_privileged_profile_columns` |
| 076 | `geo_zones` |
| 077 | `profile_effective_zone_field` |
| 078 | `api_surface_hardening` |
| 079 | `zone_admin` |
| 080 | `zone_moderators` |
| 081 | `engagement_reminder_job` |
| 082 | `report_scoped_conversation_access` |
| 083 | `fix_legacy_city_update` |
| 084 | `moderation_log_retention` |
| 085 | `my_zone_status` |
| 086 | `minor_protection` |
| 087 | `groups_by_invitation` |
