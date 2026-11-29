-- Run this file in Supabase Dashboard → SQL Editor after creating a project.
-- The browser never receives a service-role key. Learner data is accessed by
-- the Node API with the learner's Supabase access token, so these RLS policies
-- remain in force.

create table if not exists public.practice_content (
  id text primary key,
  language text not null check (language in ('Tagalog', 'English', 'Japanese', 'Korean')),
  activity text not null check (
    activity in ('easy-greetings', 'partner-practice', 'language-quiz', 'self-introductions')
  ),
  title text not null,
  description text not null,
  starter_prompt text not null,
  guidance text not null,
  updated_at timestamptz not null default now(),
  unique (language, activity)
);

create table if not exists public.conversations (
  id text primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);

create index if not exists conversations_owner_updated_idx
  on public.conversations (owner_id, updated_at desc);

create table if not exists public.learner_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  language text not null check (language in ('Tagalog', 'English', 'Japanese', 'Korean')),
  activity text not null check (
    activity in ('easy-greetings', 'partner-practice', 'language-quiz', 'self-introductions')
  ),
  sessions_started integer not null default 0 check (sessions_started >= 0),
  messages_sent integer not null default 0 check (messages_sent >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, language, activity)
);

alter table public.practice_content enable row level security;
alter table public.conversations enable row level security;
alter table public.learner_progress enable row level security;

drop policy if exists "Practice content is readable by everyone" on public.practice_content;
create policy "Practice content is readable by everyone"
  on public.practice_content for select
  using (true);

drop policy if exists "Learners read their own conversations" on public.conversations;
create policy "Learners read their own conversations"
  on public.conversations for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Learners add their own conversations" on public.conversations;
create policy "Learners add their own conversations"
  on public.conversations for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Learners update their own conversations" on public.conversations;
create policy "Learners update their own conversations"
  on public.conversations for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "Learners delete their own conversations" on public.conversations;
create policy "Learners delete their own conversations"
  on public.conversations for delete to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Learners read their own progress" on public.learner_progress;
create policy "Learners read their own progress"
  on public.learner_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Learners add their own progress" on public.learner_progress;
create policy "Learners add their own progress"
  on public.learner_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Learners update their own progress" on public.learner_progress;
create policy "Learners update their own progress"
  on public.learner_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select on public.practice_content to anon, authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update on public.learner_progress to authenticated;

insert into public.practice_content
  (id, language, activity, title, description, starter_prompt, guidance)
values
  ('tagalog-easy-greetings', 'Tagalog', 'easy-greetings', 'Easy greetings',
   'Learn one friendly Tagalog greeting at a time.',
   'Help me practice easy greetings in {{language}} at a {{level}} level. Start with one common greeting, show a simple pronunciation guide and English meaning, then wait for my reply.',
   'Teach one common greeting or polite first phrase at a time. Include a simple pronunciation guide and an English meaning when useful, then invite one short reply.'),
  ('tagalog-partner-practice', 'Tagalog', 'partner-practice', 'Practice with a partner',
   'Have a relaxed Tagalog conversation at your level.',
   'Let’s practice {{language}} together at my {{level}} level. Start with one simple question in {{language}}, and add a brief English meaning if a beginner might need it.',
   'Have a natural, supportive conversation at the learner’s level. Ask one clear question per turn and offer a brief English translation when a beginner may need it.'),
  ('tagalog-language-quiz', 'Tagalog', 'language-quiz', 'Language quiz',
   'Answer one Tagalog question at a time and get feedback in English.',
   'Start a short {{language}} quiz for my {{level}} level. Ask one question and wait for my answer. After I answer, explain the result in English.',
   'Run an interactive quiz in the practice language. Ask exactly one question, wait for the learner’s answer, then give the correct answer and brief feedback in the reply language before asking the next question.'),
  ('tagalog-self-introductions', 'Tagalog', 'self-introductions', 'Self-introductions',
   'Build a simple Tagalog introduction one detail at a time.',
   'Help me make a simple self-introduction in {{language}}. Ask me one easy question at a time, show a natural phrase with pronunciation and English meaning, and help me put the details together.',
   'Help the learner build a short self-introduction one detail at a time. Ask one simple question per turn, provide a natural practice-language phrase with pronunciation and English meaning, and combine the details into a short introduction when ready.'),
  ('english-easy-greetings', 'English', 'easy-greetings', 'Easy greetings',
   'Learn one friendly English greeting at a time.',
   'Help me practice easy greetings in {{language}} at a {{level}} level. Start with one common greeting, show a simple pronunciation guide and meaning if useful, then wait for my reply.',
   'Teach one common greeting or polite first phrase at a time. Include a simple pronunciation guide and an English meaning when useful, then invite one short reply.'),
  ('english-partner-practice', 'English', 'partner-practice', 'Practice with a partner',
   'Have a relaxed English conversation at your level.',
   'Let’s practice {{language}} together at my {{level}} level. Start with one simple question and keep the conversation relaxed.',
   'Have a natural, supportive conversation at the learner’s level. Ask one clear question per turn and offer a brief explanation when a beginner may need it.'),
  ('english-language-quiz', 'English', 'language-quiz', 'Language quiz',
   'Answer one English question at a time and get feedback.',
   'Start a short {{language}} quiz for my {{level}} level. Ask one question and wait for my answer. After I answer, explain the result simply.',
   'Run an interactive quiz in the practice language. Ask exactly one question, wait for the learner’s answer, then give the correct answer and brief feedback before asking the next question.'),
  ('english-self-introductions', 'English', 'self-introductions', 'Self-introductions',
   'Build a simple English introduction one detail at a time.',
   'Help me make a simple self-introduction in {{language}}. Ask me one easy question at a time and help me put the details together.',
   'Help the learner build a short self-introduction one detail at a time. Ask one simple question per turn and combine the details into a short introduction when ready.'),
  ('japanese-easy-greetings', 'Japanese', 'easy-greetings', 'Easy greetings',
   'Learn one friendly Japanese greeting at a time.',
   'Help me practice easy greetings in {{language}} at a {{level}} level. Start with one common greeting, show Japanese writing, romaji, and an English meaning, then wait for my reply.',
   'Teach one common greeting or polite first phrase at a time. Include Japanese writing, romaji, and an English meaning, then invite one short reply.'),
  ('japanese-partner-practice', 'Japanese', 'partner-practice', 'Practice with a partner',
   'Have a relaxed Japanese conversation at your level.',
   'Let’s practice {{language}} together at my {{level}} level. Start with one simple question in Japanese and add a brief English meaning if a beginner might need it.',
   'Have a natural, supportive conversation at the learner’s level. Ask one clear question per turn and include Japanese writing, romaji, and a brief English meaning when a beginner may need it.'),
  ('japanese-language-quiz', 'Japanese', 'language-quiz', 'Language quiz',
   'Answer one Japanese question at a time and get feedback in English.',
   'Start a short {{language}} quiz for my {{level}} level. Ask one question using Japanese writing and romaji, wait for my answer, then explain the result in English.',
   'Run an interactive quiz in the practice language. Ask exactly one question, wait for the learner’s answer, then give the correct answer and brief English feedback before asking the next question. Include romaji for Japanese words.'),
  ('japanese-self-introductions', 'Japanese', 'self-introductions', 'Self-introductions',
   'Build a simple Japanese introduction one detail at a time.',
   'Help me make a simple self-introduction in {{language}}. Ask one easy question at a time and show each phrase in Japanese writing, romaji, and English.',
   'Help the learner build a short self-introduction one detail at a time. Ask one simple question per turn, show a natural phrase in Japanese writing with romaji and English meaning, and combine the details into a short introduction when ready.'),
  ('korean-easy-greetings', 'Korean', 'easy-greetings', 'Easy greetings',
   'Learn one friendly Korean greeting at a time.',
   'Help me practice easy greetings in {{language}} at a {{level}} level. Start with one common greeting, show Korean writing, romanization, and an English meaning, then wait for my reply.',
   'Teach one common greeting or polite first phrase at a time. Include Korean writing, romanization, and an English meaning, then invite one short reply.'),
  ('korean-partner-practice', 'Korean', 'partner-practice', 'Practice with a partner',
   'Have a relaxed Korean conversation at your level.',
   'Let’s practice {{language}} together at my {{level}} level. Start with one simple question in Korean and add a brief English meaning if a beginner might need it.',
   'Have a natural, supportive conversation at the learner’s level. Ask one clear question per turn and include Korean writing, romanization, and a brief English meaning when a beginner may need it.'),
  ('korean-language-quiz', 'Korean', 'language-quiz', 'Language quiz',
   'Answer one Korean question at a time and get feedback in English.',
   'Start a short {{language}} quiz for my {{level}} level. Ask one question using Korean writing and romanization, wait for my answer, then explain the result in English.',
   'Run an interactive quiz in the practice language. Ask exactly one question, wait for the learner’s answer, then give the correct answer and brief English feedback before asking the next question. Include romanization for Korean words.'),
  ('korean-self-introductions', 'Korean', 'self-introductions', 'Self-introductions',
   'Build a simple Korean introduction one detail at a time.',
   'Help me make a simple self-introduction in {{language}}. Ask one easy question at a time and show each phrase in Korean writing, romanization, and English.',
   'Help the learner build a short self-introduction one detail at a time. Ask one simple question per turn, show a natural phrase in Korean writing with romanization and English meaning, and combine the details into a short introduction when ready.')
on conflict (language, activity) do update set
  id = excluded.id,
  title = excluded.title,
  description = excluded.description,
  starter_prompt = excluded.starter_prompt,
  guidance = excluded.guidance,
  updated_at = now();
