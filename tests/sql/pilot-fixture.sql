insert into auth.users(id,email) values
 ('10000000-0000-0000-0000-000000000001','owner-a@fixture.test'),
 ('10000000-0000-0000-0000-000000000002','owner-b@fixture.test'),
 ('10000000-0000-0000-0000-000000000003','guardian-a@fixture.test');
insert into public.academies(id,name) values
 ('20000000-0000-0000-0000-000000000001','Fixture Academy A'),
 ('20000000-0000-0000-0000-000000000002','Fixture Academy B');
insert into public.members(academy_id,user_id,role) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','owner'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','owner');
insert into public.teams(id,academy_id,name) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Fixture Team A'),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','Fixture Team B');
insert into public.players(id,academy_id,team_id,name,birth_date,gender,height_cm,weight_kg) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','لاعب اختبار',(current_date-interval '13 years')::date,'male',172,62),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','Fixture B',(current_date-interval '15 years')::date,'female',185,57);
insert into public.games(id,academy_id,team_id,date,opponent,status,our_score,their_score) values
 ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',current_date,'Fixture opponent','scheduled',42,32);
insert into public.game_periods(academy_id,game_id,period,our_score,their_score) values
 ('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',1,21,16),
 ('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',2,21,16);
update public.games set status='final' where id='50000000-0000-0000-0000-000000000001';
insert into public.sessions(id,academy_id,team_id,date,start_at,end_at) values
 ('60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',current_date,'16:00','17:00');
insert into public.session_parts(academy_id,session_id,name,minutes) values
 ('20000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','Fixture part',45);
