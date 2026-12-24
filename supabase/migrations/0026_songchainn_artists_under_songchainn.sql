-- 0026: the artist Hearths songchainn.xyz opened sit under the SONGCHAINN Hearth (Zaal,
-- 9 Dec 2026: the SONGCHAINN artists were supposed to be under SONGCHAINN, and Explore had
-- too many projects). Until now the partner route only set a parent for ZAO Music artists,
-- so SAMMIE, Sanchy, FAITH, Santana and NDA had none and each showed on Explore alone.
--
-- Fills an empty parent only: a parent an admin set (ZAO Music included) is kept. Touches
-- only Hearths the SONGCHAINN partner opened, never the SONGCHAINN Hearth itself, and no
-- other column (owner_fid stays as it is). No SONGCHAINN Hearth means no change. Safe to
-- re-run.
update hearths h
   set parent_hearth_id = p.id
  from hearths p
 where p.slug = 'songchainn'
   and h.parent_hearth_id is null
   and h.id <> p.id
   and h.metadata->>'partner' = 'songchainn';
