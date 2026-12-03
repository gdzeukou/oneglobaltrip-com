import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

export const intentions = {
  friends: 'Make friends',
  activities: 'Find activity partners',
  dating: 'Date',
};
export const prompts = {
  weekend: 'My ideal weekend looks like…',
  show: 'The first place I’d take you in my city is…',
  trip: 'A trip I’d love to share is…',
};
const interests = ['Coffee', 'Food', 'Outdoors', 'Music', 'Culture', 'Travel'];

export type Answers = {
  intentions: string[];
  interests: string[];
  prompt_key: keyof typeof prompts;
  prompt_answer: string;
};

export type ProfileSubmission = Answers & { name: string; city: string; adult: boolean };

export function SocialOnboarding({ name, city, answers, busy, failed, onSave, onCancel }: {
  name: string;
  city: string;
  answers?: Answers;
  busy: boolean;
  failed: boolean;
  onSave: (data: ProfileSubmission) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState(name);
  const [homeCity, setHomeCity] = useState(city);
  const [selected, setSelected] = useState(answers?.intentions ?? []);
  const [topics, setTopics] = useState(answers?.interests ?? []);
  const [prompt, setPrompt] = useState<keyof typeof prompts>(answers?.prompt_key ?? 'weekend');
  const [answer, setAnswer] = useState(answers?.prompt_answer ?? '');
  const [adult, setAdult] = useState(false);
  const toggle = (items: string[], value: string) =>
    items.includes(value) ? items.filter((item) => item !== value) : [...items, value];
  const valid = [displayName.trim() && homeCity.trim() && adult, selected.length && topics.length, answer.trim()][step];
  return (
    <form className="max-w-lg space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!valid || busy) return;
      if (step < 2) setStep(step + 1);
      else onSave({ name: displayName.trim(), city: homeCity.trim(), adult, intentions: selected,
        interests: topics, prompt_key: prompt, prompt_answer: answer.trim() });
    }}>
      <p className="ogt-muted">Social profile · Step {step + 1} of 3</p>
      {step === 0 && <div className="space-y-3">
        <h3 className="ogt-h3">Introduce yourself</h3>
        <label className="block space-y-1">Display name<Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} required /></label>
        <label className="block space-y-1">Home city<Input value={homeCity} onChange={(event) => setHomeCity(event.target.value)} maxLength={100} required /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} /> I confirm that I am 18 or older.</label>
      </div>}
      {step === 1 && <div className="space-y-3">
        <fieldset className="space-y-2"><legend className="ogt-h3">Who would you like to meet?</legend>
          <div className="flex flex-wrap gap-2">{Object.entries(intentions).map(([key, label]) =>
            <Button key={key} type="button" aria-pressed={selected.includes(key)} variant={selected.includes(key) ? 'default' : 'outline'}
              onClick={() => setSelected(toggle(selected, key))}>{label}</Button>)}</div>
        </fieldset>
        <fieldset className="space-y-2"><legend>What do you enjoy doing?</legend>
          <div className="flex flex-wrap gap-2">{interests.map((topic) =>
            <Button key={topic} type="button" aria-pressed={topics.includes(topic)} variant={topics.includes(topic) ? 'default' : 'outline'}
              onClick={() => setTopics(toggle(topics, topic))}>{topic}</Button>)}</div>
        </fieldset>
      </div>}
      {step === 2 && <div className="space-y-3">
        <label className="block space-y-1">Conversation prompt
          <select className="block w-full rounded-md border bg-background p-2" value={prompt} onChange={(event) => setPrompt(event.target.value as keyof typeof prompts)}>
            {Object.entries(prompts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="block space-y-1">Your answer<Textarea value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={280} required /></label>
        <p className="ogt-muted">Publishing makes your public profile discoverable. People with a shared intention can see this answer in social discovery.</p>
      </div>}
      {failed && <p role="alert">Your profile could not be saved. Try again.</p>}
      <div className="flex flex-wrap gap-2">
        {step > 0 && <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(step - 1)}>Back</Button>}
        {onCancel && <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>}
        <Button type="submit" disabled={!valid || busy}>{step === 2 ? 'Publish profile' : 'Continue'}</Button>
      </div>
    </form>
  );
}
