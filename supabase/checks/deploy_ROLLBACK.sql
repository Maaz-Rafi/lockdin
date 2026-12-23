-- ROLLBACK. Only if something goes wrong after STEP B. Puts back the functions, settings and permissions that
-- STEP A saved. It leaves the two new tables (student_study_cards, guide_lesson_cache) in place so saved cards
-- are never deleted. Run it as one batch; afterwards redeploy the previous site version.
do $$
declare r record;
begin
  if to_regclass('predeploy_20261223.functions') is null then
    raise exception 'No saved copy found: STEP A was never run.';
  end if;
  for r in select definition from predeploy_20261223.functions loop
    execute r.definition;
  end loop;

  update public.ai_gateway_config c set settings = s.settings
    from predeploy_20261223.ai_gateway_config s where c.singleton and s.singleton;

  update public.feature_gates g set daily_limit = s.daily_limit
    from predeploy_20261223.feature_gates s where g.feature_key = s.feature_key;

  update public.guide_persona_versions g
     set tone_dial = s.tone_dial, emoji_level = s.emoji_level,
         hinglish_enabled = s.hinglish_enabled, style_instructions = s.style_instructions
    from predeploy_20261223.guide_persona_versions s where g.id = s.id;

  -- Table-level read permissions on the guide tables, as they were.
  for r in select * from predeploy_20261223.table_grants loop
    execute format('grant %s on public.%I to %I', r.privilege_type, r.table_name, r.grantee);
  end loop;
end $$;

select 'restored' as status,
       (select settings->'paidControls' from public.ai_gateway_config where singleton) as ai_limit;
