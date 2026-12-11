import React, { useEffect, useState } from 'react';
import index, { loaders, type BlogPost, type BlogSummary } from 'virtual:blog-index';
import './blog.css';

export const blogPosts: BlogSummary[] = index;
/** Articles that mention a tool, newest first. Shown on that tool's page. */
export const postsForTool = (toolId: string) => blogPosts.filter(post => post.tools.includes(toolId)).slice(0, 4);
export const findPost = (path: string) => blogPosts.find(post => '/blog/' + post.slug === path);

const TAG_NAMES: Record<string, string> = { pdf: 'PDF', images: 'Images', 'audio-video': 'Audio and video', privacy: 'Privacy', forms: 'Forms', documents: 'Documents', guides: 'Guides' };
const longDate = (date: string) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function PostCard({ post }: { post: BlogSummary }) {
  return <a className="post-card" href={'/blog/' + post.slug}>
    <span className="post-tag">{TAG_NAMES[post.tag] ?? post.tag}</span>
    <h2>{post.title}</h2>
    <p>{post.description}</p>
    <small><time dateTime={post.date}>{longDate(post.date)}</time> · {post.minutes} min read</small>
  </a>;
}

export function BlogIndex() {
  const [tag, setTag] = useState('all');
  const tags = [...new Set(blogPosts.map(post => post.tag))];
  const shown = blogPosts.filter(post => tag === 'all' || post.tag === tag);
  return <>
    <div className="category-heading"><a href="/">All tools <span>/</span></a><h1>Blog<span style={{ color: '#537738' }}>.</span></h1><p>Practical guides to PDFs, photos, audio and video, and to keeping your files private.</p></div>
    {tags.length > 1 && <div className="post-filters" role="group" aria-label="Filter articles by topic">
      {['all', ...tags].map(id => <button key={id} type="button" aria-pressed={tag === id} onClick={() => setTag(id)}>{id === 'all' ? 'All' : TAG_NAMES[id] ?? id}</button>)}
    </div>}
    {shown.length ? <div className="post-list">{shown.map(post => <PostCard key={post.slug} post={post} />)}</div> : <p className="post-empty">No articles yet.</p>}
  </>;
}

/** Small list of guides for a tool page. Renders nothing when no article mentions the tool. */
export function ToolGuides({ toolId }: { toolId: string }) {
  const posts = postsForTool(toolId);
  if (!posts.length) return null;
  return <section className="tool-guides"><h2>Guides</h2><ul>{posts.map(post => <li key={post.slug}><a href={'/blog/' + post.slug}>{post.title}</a><span>{post.minutes} min read</span></li>)}</ul></section>;
}

export function BlogArticle({ summary, toolLink }: { summary: BlogSummary; toolLink: (toolId: string) => React.ReactNode }) {
  const [post, setPost] = useState<BlogPost | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setPost(null); setFailed(false);
    loaders[summary.slug]().then(module => { if (active) setPost(module.default); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [summary.slug]);
  const related = summary.related.map(slug => blogPosts.find(candidate => candidate.slug === slug)).filter((candidate): candidate is BlogSummary => !!candidate);
  const more = related.length ? related : blogPosts.filter(candidate => candidate.slug !== summary.slug && candidate.tag === summary.tag).slice(0, 3);
  return <article className="post">
    <div className="post-header">
      <nav className="breadcrumb" aria-label="Breadcrumb"><a href="/">OhMyFiles</a><span>/</span><a href="/blog">Blog</a></nav>
      <span className="post-tag">{TAG_NAMES[summary.tag] ?? summary.tag}</span>
      <h1>{summary.title}</h1>
      <p className="post-lede">{summary.description}</p>
      <small><time dateTime={summary.date}>{longDate(summary.date)}</time>{summary.updated !== summary.date && <> · Updated <time dateTime={summary.updated}>{longDate(summary.updated)}</time></>} · {summary.minutes} min read</small>
    </div>
    {failed ? <p role="alert">This article could not be loaded. Check your connection and reload the page.</p>
      : !post ? <p className="post-loading" aria-live="polite">Loading the article.</p>
      : <>
        {post.headings.length > 3 && <nav className="post-contents" aria-label="In this article"><h2>In this article</h2><ol>{post.headings.map(heading => <li key={heading.id}><a href={'#' + heading.id}>{heading.text}</a></li>)}</ol></nav>}
        <div className="post-body" dangerouslySetInnerHTML={{ __html: post.html }} />
        <section className="post-tools"><h2>Tools in this article</h2><div className="tool-list">{summary.tools.map(id => <React.Fragment key={id}>{toolLink(id)}</React.Fragment>)}</div></section>
        <section className="post-faqs"><h2>Questions and answers</h2>{post.faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</section>
      </>}
    {more.length > 0 && <section className="post-more"><h2>Keep reading</h2><div className="post-list">{more.map(candidate => <PostCard key={candidate.slug} post={candidate} />)}</div></section>}
  </article>;
}
