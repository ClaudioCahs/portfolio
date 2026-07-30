'use client';

import { useState } from 'react';
import type { Brief } from '@portfolio/schema';
import {
  EditableSection,
  Input,
  RemoveButton,
  TextArea,
} from '@/components/EditableSection';

interface Props {
  projectId: string;
  brief: Brief;
  onDone: () => void;
}

/**
 * The correction screen.
 *
 * The most important screen for trust: it takes the extraction from "the
 * computer decided this about me" to "here's what we read, fix anything".
 * Everything downstream treats this as fact, so all of it has to be the
 * student's to change — every section, every field, add and remove included.
 */
export function BriefStep({ projectId, brief: initial, onDone }: Props) {
  const [brief, setBrief] = useState<Brief>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function edit(update: (draft: Brief) => void) {
    setBrief((current) => {
      const draft = structuredClone(current) as Brief;
      update(draft);
      return draft;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/extract`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brief }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "We couldn't save that.");
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg">
      <div>
        <h1>Here's what we read</h1>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          Check it over and fix anything that's wrong or missing — every section has an
          Edit button. None of this goes on your site as-is; it's what we'll talk about
          next.
        </p>
      </div>

      {brief.notes.length > 0 && (
        <div className="notice notice-warn">
          <strong>A few things worth checking:</strong>
          <ul style={{ marginTop: '0.5rem', paddingLeft: '1.2rem' }}>
            {brief.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* ---- About you ---------------------------------------------------- */}
      <EditableSection
        title="About you"
        edit={
          <div>
            <Input
              label="Your name"
              value={brief.person.name}
              placeholder="How you want to be introduced"
              onChange={(value) => edit((d) => void (d.person.name = value))}
            />
            <div className="grid-2">
              <Input
                label="Email"
                value={brief.person.email}
                placeholder="Only shown if you want it"
                onChange={(value) => edit((d) => void (d.person.email = value))}
              />
              <Input
                label="Where you're based"
                value={brief.person.location}
                placeholder="City, country"
                onChange={(value) => edit((d) => void (d.person.location = value))}
              />
            </div>
            <TextArea
              label="Links"
              rows={3}
              value={brief.person.links.map((l) => `${l.label}: ${l.url}`).join('\n')}
              help="One per line, like  GitHub: https://github.com/you"
              placeholder="GitHub: https://github.com/you"
              onChange={(value) =>
                edit((d) => {
                  d.person.links = value
                    .split('\n')
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .map((line) => {
                      const at = line.indexOf(':');
                      return at === -1
                        ? { label: 'Link', url: line }
                        : { label: line.slice(0, at).trim(), url: line.slice(at + 1).trim() };
                    });
                })
              }
            />
          </div>
        }
      >
        <div className="stack" style={{ gap: '0.35rem' }}>
          <div className="entry-title">{brief.person.name || <em className="muted">No name yet</em>}</div>
          {brief.person.email && <div className="entry-sub">{brief.person.email}</div>}
          {brief.person.location && <div className="entry-sub">{brief.person.location}</div>}
          {brief.person.links.length > 0 && (
            <div className="chip-row">
              {brief.person.links.map((link, index) => (
                <span className="chip" key={index}>
                  {link.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </EditableSection>

      {/* ---- Experience --------------------------------------------------- */}
      <EditableSection
        title="Experience"
        count={`${brief.experience.length} ${brief.experience.length === 1 ? 'role' : 'roles'}`}
        isEmpty={brief.experience.length === 0}
        empty="We didn't find any jobs on your CV."
        addLabel="role"
        onAdd={() =>
          edit((d) =>
            void d.experience.push({
              organization: '',
              role: '',
              dates: '',
              location: '',
              bullets: [],
              source: 'added by you',
            }),
          )
        }
        edit={
          <div>
            {brief.experience.map((role, index) => (
              <div className="entry" key={index}>
                <Input
                  label="Job title"
                  value={role.role}
                  onChange={(value) => edit((d) => void (d.experience[index]!.role = value))}
                />
                <div className="grid-2">
                  <Input
                    label="Where"
                    value={role.organization}
                    onChange={(value) =>
                      edit((d) => void (d.experience[index]!.organization = value))
                    }
                  />
                  <Input
                    label="When"
                    value={role.dates}
                    onChange={(value) => edit((d) => void (d.experience[index]!.dates = value))}
                  />
                </div>
                <TextArea
                  label="What you did"
                  rows={4}
                  value={role.bullets.join('\n')}
                  help="One point per line. This is the part recruiters actually read."
                  placeholder="Wrote and ran test cases against new features"
                  onChange={(value) =>
                    edit((d) => {
                      d.experience[index]!.bullets = value
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean);
                    })
                  }
                />
                <RemoveButton
                  label="role"
                  onClick={() => edit((d) => void d.experience.splice(index, 1))}
                />
              </div>
            ))}
          </div>
        }
      >
        <div>
          {brief.experience.map((role, index) => (
            <div className="entry" key={index}>
              <div className="entry-title">{role.role}</div>
              <div className="entry-sub">
                {role.organization}
                {role.dates ? ` · ${role.dates}` : ''}
              </div>
              {role.bullets.length > 0 ? (
                <ul className="entry-bullets">
                  {role.bullets.map((bullet, bulletIndex) => (
                    <li key={bulletIndex}>{bullet}</li>
                  ))}
                </ul>
              ) : (
                <div className="entry-sub" style={{ marginTop: '0.35rem', fontStyle: 'italic' }}>
                  No description — worth adding what you actually did here.
                </div>
              )}
            </div>
          ))}
        </div>
      </EditableSection>

      {/* ---- Education ---------------------------------------------------- */}
      <EditableSection
        title="Education"
        count={`${brief.education.length}`}
        isEmpty={brief.education.length === 0}
        empty="We didn't find any studies on your CV."
        addLabel="qualification"
        onAdd={() =>
          edit((d) =>
            void d.education.push({
              institution: '',
              qualification: '',
              dates: '',
              location: '',
              focus: '',
              honors: '',
              source: 'added by you',
            }),
          )
        }
        edit={
          <div>
            {brief.education.map((degree, index) => (
              <div className="entry" key={index}>
                <Input
                  label="What you studied"
                  value={degree.qualification}
                  onChange={(value) =>
                    edit((d) => void (d.education[index]!.qualification = value))
                  }
                />
                <div className="grid-2">
                  <Input
                    label="Where"
                    value={degree.institution}
                    onChange={(value) =>
                      edit((d) => void (d.education[index]!.institution = value))
                    }
                  />
                  <Input
                    label="When"
                    value={degree.dates}
                    onChange={(value) => edit((d) => void (d.education[index]!.dates = value))}
                  />
                </div>
                <Input
                  label="Focus or grade"
                  value={degree.focus || degree.honors}
                  placeholder="Optional"
                  onChange={(value) => edit((d) => void (d.education[index]!.focus = value))}
                />
                <RemoveButton
                  label="qualification"
                  onClick={() => edit((d) => void d.education.splice(index, 1))}
                />
              </div>
            ))}
          </div>
        }
      >
        <div>
          {brief.education.map((degree, index) => (
            <div className="entry" key={index}>
              <div className="entry-title">{degree.qualification}</div>
              <div className="entry-sub">
                {degree.institution}
                {degree.dates ? ` · ${degree.dates}` : ''}
              </div>
              {(degree.focus || degree.honors) && (
                <div className="entry-sub">{degree.focus || degree.honors}</div>
              )}
            </div>
          ))}
        </div>
      </EditableSection>

      {/* ---- Skills ------------------------------------------------------- */}
      <EditableSection
        title="Skills"
        isEmpty={brief.skills.length === 0}
        empty="No skills found on your CV."
        addLabel="group"
        onAdd={() =>
          edit((d) => void d.skills.push({ group: '', items: [], source: 'added by you' }))
        }
        edit={
          <div>
            {brief.skills.map((group, index) => (
              <div className="entry" key={index}>
                <Input
                  label="Group name"
                  value={group.group}
                  placeholder="e.g. Programming"
                  onChange={(value) => edit((d) => void (d.skills[index]!.group = value))}
                />
                <TextArea
                  label="Skills"
                  rows={2}
                  value={group.items.join(', ')}
                  help="Separated by commas."
                  onChange={(value) =>
                    edit((d) => {
                      d.skills[index]!.items = value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean);
                    })
                  }
                />
                <RemoveButton
                  label="group"
                  onClick={() => edit((d) => void d.skills.splice(index, 1))}
                />
              </div>
            ))}
          </div>
        }
      >
        <div className="stack" style={{ gap: '0.7rem' }}>
          {brief.skills.map((group, index) => (
            <div key={index}>
              <div className="entry-title">{group.group}</div>
              <div className="chip-row">
                {group.items.map((item, itemIndex) => (
                  <span className="chip" key={itemIndex}>
                    {item}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </EditableSection>

      {/* ---- Languages ---------------------------------------------------- */}
      <EditableSection
        title="Languages"
        isEmpty={brief.languages.length === 0}
        empty="No languages found on your CV."
        addLabel="language"
        onAdd={() => edit((d) => void d.languages.push({ language: '', level: '' }))}
        edit={
          <div>
            {brief.languages.map((language, index) => (
              <div className="entry" key={index}>
                <div className="grid-2">
                  <Input
                    label="Language"
                    value={language.language}
                    onChange={(value) => edit((d) => void (d.languages[index]!.language = value))}
                  />
                  <Input
                    label="Level"
                    value={language.level}
                    placeholder="Native, C1, B2…"
                    onChange={(value) => edit((d) => void (d.languages[index]!.level = value))}
                  />
                </div>
                <RemoveButton
                  label="language"
                  onClick={() => edit((d) => void d.languages.splice(index, 1))}
                />
              </div>
            ))}
          </div>
        }
      >
        <div className="chip-row">
          {brief.languages.map((language, index) => (
            <span className="chip" key={index}>
              {language.language}
              {language.level ? ` · ${language.level}` : ''}
            </span>
          ))}
        </div>
      </EditableSection>

      {/* ---- Projects ----------------------------------------------------- */}
      <EditableSection
        title="Projects"
        isEmpty={brief.projects.length === 0}
        empty="No projects on your CV — you can add any you'd like to show."
        addLabel="project"
        onAdd={() =>
          edit((d) =>
            void d.projects.push({
              title: '',
              description: '',
              tech: [],
              links: [],
              source: 'added by you',
            }),
          )
        }
        edit={
          <div>
            {brief.projects.map((project, index) => (
              <div className="entry" key={index}>
                <Input
                  label="Title"
                  value={project.title}
                  onChange={(value) => edit((d) => void (d.projects[index]!.title = value))}
                />
                <TextArea
                  label="What it is"
                  rows={3}
                  value={project.description}
                  onChange={(value) => edit((d) => void (d.projects[index]!.description = value))}
                />
                <TextArea
                  label="Tools used"
                  rows={2}
                  value={project.tech.join(', ')}
                  help="Separated by commas."
                  onChange={(value) =>
                    edit((d) => {
                      d.projects[index]!.tech = value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean);
                    })
                  }
                />
                <RemoveButton
                  label="project"
                  onClick={() => edit((d) => void d.projects.splice(index, 1))}
                />
              </div>
            ))}
          </div>
        }
      >
        <div>
          {brief.projects.map((project, index) => (
            <div className="entry" key={index}>
              <div className="entry-title">{project.title}</div>
              {project.description && <div className="entry-sub">{project.description}</div>}
              {project.tech.length > 0 && (
                <div className="chip-row">
                  {project.tech.map((item, itemIndex) => (
                    <span className="chip" key={itemIndex}>
                      {item}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </EditableSection>

      {/* ---- Awards ------------------------------------------------------- */}
      <EditableSection
        title="Awards"
        isEmpty={brief.awards.length === 0}
        empty="No awards on your CV."
        addLabel="award"
        onAdd={() =>
          edit((d) =>
            void d.awards.push({ title: '', organization: '', date: '', source: 'added by you' }),
          )
        }
        edit={
          <div>
            {brief.awards.map((award, index) => (
              <div className="entry" key={index}>
                <Input
                  label="What you won"
                  value={award.title}
                  onChange={(value) => edit((d) => void (d.awards[index]!.title = value))}
                />
                <div className="grid-2">
                  <Input
                    label="From"
                    value={award.organization}
                    onChange={(value) =>
                      edit((d) => void (d.awards[index]!.organization = value))
                    }
                  />
                  <Input
                    label="When"
                    value={award.date}
                    onChange={(value) => edit((d) => void (d.awards[index]!.date = value))}
                  />
                </div>
                <RemoveButton
                  label="award"
                  onClick={() => edit((d) => void d.awards.splice(index, 1))}
                />
              </div>
            ))}
          </div>
        }
      >
        <div>
          {brief.awards.map((award, index) => (
            <div className="entry" key={index}>
              <div className="entry-title">{award.title}</div>
              <div className="entry-sub">
                {award.organization}
                {award.date ? ` · ${award.date}` : ''}
              </div>
            </div>
          ))}
        </div>
      </EditableSection>

      {/* ---- Summary ------------------------------------------------------ */}
      <EditableSection
        title="Intro"
        isEmpty={!brief.summary}
        empty="Your CV has no summary paragraph. You can write one, or skip it."
        edit={
          <TextArea
            label="A sentence or two about you"
            rows={4}
            value={brief.summary}
            onChange={(value) => edit((d) => void (d.summary = value))}
          />
        }
      >
        <p className="small">{brief.summary}</p>
      </EditableSection>

      {error && <p className="notice notice-error">{error}</p>}

      <div className="row">
        <button className="btn btn-primary btn-lg" onClick={save} disabled={busy}>
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {busy ? 'Saving…' : 'Looks right — continue'}
        </button>
      </div>
    </div>
  );
}
