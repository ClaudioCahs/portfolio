import Link from 'next/link';
import { getUserId } from '@/lib/session';
import { listProjects } from '@/lib/store';
import { StartButton } from '@/components/StartButton';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  new: 'Just started',
  extracted: 'CV read',
  interviewing: 'Answering questions',
  building: 'Choosing a look',
  ready: 'Ready to publish',
  published: 'Published',
};

export default async function Home() {
  const userId = await getUserId();
  const projects = listProjects(userId);

  return (
    <main className="shell shell--narrow">
      <div className="stack-lg">
        <div>
          <h1>Make a website that actually sounds like you.</h1>
          <p className="muted" style={{ marginTop: '0.75rem', fontSize: '1.05rem' }}>
            Upload your CV, answer a few questions about yourself, and get a personal
            site you can download or publish. No coding, and nothing to install.
          </p>
        </div>

        <div className="card">
          <h2>How it works</h2>
          <ol className="stack" style={{ marginTop: '1rem', paddingLeft: '1.2rem' }}>
            <li>
              <strong>Upload your CV.</strong>{' '}
              <span className="muted">We read it and show you what we found so you can fix anything.</span>
            </li>
            <li>
              <strong>Answer some questions.</strong>{' '}
              <span className="muted">
                About your work, your interests, and how you want the site to feel. Skip
                anything you'd rather not answer.
              </span>
            </li>
            <li>
              <strong>Pick a look.</strong>{' '}
              <span className="muted">Choose a style, or describe one and we'll put it together.</span>
            </li>
            <li>
              <strong>Publish it.</strong>{' '}
              <span className="muted">
                Push it to GitHub, or download the whole site and host it wherever you like.
              </span>
            </li>
          </ol>

          <div style={{ marginTop: '1.75rem' }}>
            <StartButton />
          </div>
        </div>

        {projects.length > 0 && (
          <div>
            <h2 style={{ marginBottom: '0.75rem' }}>Your sites</h2>
            <div className="stack">
              {projects.map((project) => (
                <Link
                  key={project.id}
                  href={`/project/${project.id}`}
                  className="card spread"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div>
                    <div style={{ fontWeight: 650 }}>{project.title}</div>
                    <div className="muted small">
                      {STATUS_LABEL[project.status] ?? project.status} · updated{' '}
                      {new Date(project.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <span className="btn btn-secondary">Continue</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <p className="muted tiny">
          Your CV is processed by Anthropic's Claude to read it and write your first draft.
          You can delete your data at any time from the project page.
        </p>
      </div>
    </main>
  );
}
