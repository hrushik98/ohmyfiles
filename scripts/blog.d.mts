export interface BlogMeta { title: string; description: string; date: string; updated: string; tag: string; tools: string[]; faqs: [string, string][]; related: string[]; minutes: number; words: number }
export interface LoadedPost { slug: string; html: string; headings: { id: string; text: string }[]; meta: BlogMeta }
export const BLOG_DIR: string;
export const BLOG_TAGS: string[];
export function loadPosts(): Promise<LoadedPost[]>;
export function summarize(post: LoadedPost): BlogMeta & { slug: string };
