-- Behaviour test for migration 0036, run by scripts/check-migrations.sh on a throwaway
-- database. Every check raises on failure. The whole file is rolled back.
do $$
declare
  h uuid; ev uuid; r record; first_ticket uuid; n integer;
begin
  insert into hearths (slug, type, name) values ('ticket-test', 'culture', 'Ticket test') returning id into h;
  insert into hearth_events (hearth_id, created_by, name, place, starts_at, ends_at, capacity)
  values (h, 'fid:1', 'Test night', 'Lusaka', now() + interval '1 day', now() + interval '2 days', 2)
  returning id into ev;

  select * into r from claim_event_ticket(ev, 'fid:10', '  Ada  ');
  assert r.outcome = 'claimed' and r.ticket_id is not null, 'first claim';
  first_ticket := r.ticket_id;
  assert (select door_name from event_tickets where id = first_ticket) = 'Ada', 'name is trimmed';

  select * into r from claim_event_ticket(ev, 'fid:10', 'Ada again');
  assert r.outcome = 'already' and r.ticket_id = first_ticket, 'a second claim returns the same ticket';

  select * into r from claim_event_ticket(ev, 'acct:abc', 'Ben');
  assert r.outcome = 'claimed', 'second person';
  select * into r from claim_event_ticket(ev, 'fid:12', 'Cam');
  assert r.outcome = 'full' and r.ticket_id is null, 'the event is full';
  select * into r from claim_event_ticket(ev, 'fid:10', 'Ada');
  assert r.outcome = 'already', 'a holder still sees their ticket when the event is full';
  select count(*) into n from event_tickets where event_id = ev;
  assert n = 2, 'never more tickets than seats';

  update hearth_events set capacity = 3, cancelled_at = now() where id = ev;
  select * into r from claim_event_ticket(ev, 'fid:13', 'Dee');
  assert r.outcome = 'closed', 'a cancelled event gives no tickets';
  update hearth_events set cancelled_at = null, starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' where id = ev;
  select * into r from claim_event_ticket(ev, 'fid:13', 'Dee');
  assert r.outcome = 'closed', 'a finished event gives no tickets';
  select * into r from claim_event_ticket(gen_random_uuid(), 'fid:13', 'Dee');
  assert r.outcome = 'missing', 'an unknown event';

  begin
    update hearth_events set hat_id = '123' where id = ev;
    raise exception 'a hat without a chain was accepted';
  exception when check_violation then null;
  end;

  delete from hearths where id = h;
  select count(*) into n from event_tickets where event_id = ev;
  assert n = 0, 'tickets go when the Hearth goes';
end;
$$;
