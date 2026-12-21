import './globals.css';
import { api, webRelease } from '../lib/api';

export const metadata = {
  title: 'Course Platform · eks-gitops-platform demo',
  description: 'Reference app deployed with Helm and Argo CD. Infrastructure in AWS CDK and Terraform.',
};
export const dynamic = 'force-dynamic';

async function Release() {
  const info = await api('/api/info').catch(() => null);
  const short = (s) => String(s || '').slice(0, 7);
  return (
    <div className="release" aria-label="What is running right now">
      <span className={`env env-${info?.environment || 'unknown'}`}>{info?.environment || 'api unreachable'}</span>
      {info && <>
        <span>api <b>{info.version}</b> <code>{short(info.commit)}</code> on <code>{info.pod}</code></span>
        <span>web <b>{webRelease.version}</b> <code>{short(webRelease.commit)}</code> on <code>{webRelease.pod}</code></span>
        <span>cluster <code>{info.cluster}</code></span>
      </>}
    </div>
  );
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <header>
          <a href="/" className="brand">Course Platform</a>
          <nav>
            <a href="https://github.com/AbdulWahabTanveer/eks-gitops-platform">Source</a>
          </nav>
        </header>
        <Release />
        <main>{children}</main>
        <footer>
          A demo app for <a href="https://github.com/AbdulWahabTanveer/eks-gitops-platform">eks-gitops-platform</a>:
          deployed by Argo CD from Git, packaged with Helm. The banner above shows which build and pod served this page.
        </footer>
      </body>
    </html>
  );
}
