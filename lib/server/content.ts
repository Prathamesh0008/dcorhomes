import content from '@/data/site/editorial.json';
import guides from '@/data/site/guides.json';

export type ArticleImageBlock = {
  type: 'image';
  src: string;
  alt?: string;
};

export type ArticleBlock =
  | ArticleImageBlock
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

export type ArticleSection = {
  heading: string;
  paragraphs: string[];
  blocks?: ArticleBlock[];
  image?: string;
  imageAlt?: string;
};

export type EditorialArticle = {
  slug: string;
  title: string;
  seoTitle?: string;
  description: string;
  image: string;
  imageAlt?: string;
  body: string[];

  sections?: ArticleSection[];

  faqs?: {
    question: string;
    answer: string;
  }[];

  publishedAt?: string;
  updatedAt?: string;
  relatedSlugs?: string[];
};

// Apply these seven images only to the 2027 curtain trends article.
// The original editorial.json and guides.json do not need to be changed.
export const CURTAIN_TRENDS_SLUG = 'best-curtain-designs-for-indian-homes-2027';
export const MODERN_FLATS_SLUG = 'modern-curtain-designs-for-2bhk-and-3bhk-flats';

export type ArticleBlockGroup = {
  blocks: Exclude<ArticleBlock, ArticleImageBlock>[];
  images: ArticleImageBlock[];
};

// An image belongs to its current subheading and its following content,
// up to the next subheading. Introductory text remains in its own group.
export function groupArticleBlocks(blocks: ArticleBlock[]): ArticleBlockGroup[] {
  const groups: ArticleBlockGroup[] = [];
  let group: ArticleBlockGroup = { blocks: [], images: [] };

  function finishGroup() {
    if (group.blocks.length || group.images.length) {
      groups.push(group);
      group = { blocks: [], images: [] };
    }
  }

  for (const block of blocks) {
    if (block.type === 'heading') finishGroup();

    if (block.type === 'image') {
      group.images.push(block);
    } else {
      group.blocks.push(block);
    }
  }

  finishGroup();
  return groups;
}


const curtainTrendSectionImages: Record<
  string,
  { image: string; imageAlt: string }
> = {
  '1. Layered Sheer and Blackout Curtains': {
    image: '/images/Blog_Images/b1.png',
    imageAlt: 'Layered sheer and blackout curtain design inspiration',
  },
  '2. Linen Curtains for a Natural Look': {
    image: '/images/Blog_Images/b2.png',
    imageAlt: 'Linen curtain design inspiration for Indian homes',
  },
  '3. Floor-to-Ceiling Curtain Designs': {
    image: '/images/Blog_Images/b3.png',
    imageAlt: 'Floor-to-ceiling curtain design inspiration',
  },
  '4. Textured Fabric Curtains': {
    image: '/images/Blog_Images/b4.png',
    imageAlt: 'Textured fabric curtain design inspiration',
  },
  '5. Earthy and Nature-Inspired Curtain Colours': {
    image: '/images/Blog_Images/b5.png',
    imageAlt: 'Earthy and nature-inspired curtain colour inspiration',
  },
  '6. Velvet Curtains for Luxury Interiors': {
    image: '/images/Blog_Images/b6.png',
    imageAlt: 'Velvet curtain design inspiration for luxury interiors',
  },
  '7. Minimalist and Plain Curtain Designs': {
    image: '/images/Blog_Images/b7.png',
    imageAlt: 'Minimalist and plain curtain design inspiration',
  },
};

function addCurtainTrendImages(article: EditorialArticle): EditorialArticle {
  if (article.slug !== CURTAIN_TRENDS_SLUG || !article.sections) {
    return article;
  }

  return {
    ...article,
    sections: article.sections.map((section) => {
      const imageDetails = curtainTrendSectionImages[section.heading];

      return imageDetails
        ? { ...section, ...imageDetails }
        : section;
    }),
  };
}

export async function editorialContent() {
  const articles = [
    ...content.articles,
    ...guides,
  ] as EditorialArticle[];

  return structuredClone({
    ...content,
    articles: articles.map(addCurtainTrendImages),
  });
}
