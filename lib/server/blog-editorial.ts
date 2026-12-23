import { editorialContent } from './content';
import { publishedBlogs } from './blogs';
import { originals } from './blog-originals';

export async function visibleArticles() {
  const { articles } = await editorialContent();
  const blogs = await publishedBlogs();
  return articles.flatMap(article => {
    const id = 'inspiration:' + article.slug;
    if (!originals.some(b => b.id === id)) return [article];
    const post = blogs.find(b => b.id === id);
    if (!post) return [];
    if (!post.revision) return [article];
    const keep = post.blocks.some(block => block.type === 'original');
    return [{
      ...article, title: post.title, image: post.cover, imageAlt: post.title,
      description: post.description, seoTitle: post.seoTitle, updatedAt: post.updatedAt,
      ...(!keep ? { sections: [], body: [], faqs: [] } : {}),
    }];
  });
}
