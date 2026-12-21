import content from '@/data/site/editorial.json';
import guides from '@/data/site/guides.json';

export type ArticleBlock =
  | {
      type: 'paragraph' | 'heading';
      text: string;
    }
  | {
      type: 'list';
      items: string[];
    }
  | {
      type: 'table';
      headers: string[];
      rows: string[][];
    };

export type EditorialArticle = {
  slug: string;
  title: string;
  seoTitle?: string;
  description: string;
  image: string;
  imageAlt?: string;
  body: string[];

  sections?: {
    heading: string;
    paragraphs: string[];
    blocks?: ArticleBlock[];
  }[];

  faqs?: {
    question: string;
    answer: string;
  }[];

  publishedAt?: string;
  updatedAt?: string;
  relatedSlugs?: string[];
};

export async function editorialContent() {
  return structuredClone({
    ...content,
    articles: [
      ...content.articles,
      ...guides,
    ] as EditorialArticle[],
  });
}