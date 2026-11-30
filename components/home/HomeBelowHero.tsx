
import Link from 'next/link';
import { ArrowRight, Plus } from 'lucide-react';
import Container from '@/components/ui/Container';
import HomeFabricCollection from './HomeFabricCollection';
import HomeClientExperiences from './HomeClientExperiences';
import HomeContactForm from './HomeContactForm';
import contactStyles from './HomeContact.module.css';
import { homepageCatalogue } from '@/lib/server/homepage-catalogue';
import { editorialContent } from '@/lib/server/content';



const questions = [
  [
    'What types of curtains do you offer?',
    'We offer a wide range of curtain fabrics, including blackout, sheer, linen, silk, velvet, textured, and layered options to suit different spaces and interior styles.',
  ],
  [
    'Can I request custom sizes and fabric combinations?',
    'Contact our team to discuss your preferred measurements, colours, textures, and fabric combinations for your space.',
  ],
  [
    'Do you offer measurement and installation services?',
    'Our measurement guide helps you measure your windows accurately. Contact our team to discuss measurement and installation assistance in your location.',
  ],
  [
    'How do I book a consultation with your team?',
    'You can contact our team through the enquiry form or Contact Us page. Share your requirements, and our team will help you explore suitable fabric options.',
  ],
  [
    'What makes Dcorhome different from others?',
    'Dcorhome combines 20 years of experience with a wide selection of quality fabrics, thoughtful designs, competitive pricing, and personalised service.',
  ],
  [
    'Are your curtains suitable for commercial spaces too?',
    'Yes. We serve residential and commercial clients, offering curtain and upholstery fabric options for offices, hotels, restaurants, retail spaces, and other interiors.',
  ],
  [
    'What is your delivery timeline?',
    'Delivery timelines depend on fabric availability, order quantity, customisation requirements, and your location. Contact our team for an estimated delivery date.',
  ],
  [
    'Do you provide after-sales support or maintenance tips?',
    'Contact our team for fabric-specific care instructions, cleaning recommendations, and guidance on maintaining your curtains and upholstery fabrics.',
  ],
  [
    'Can I view fabric samples before ordering?',
    'Contact our team to discuss available fabric samples and explore the colours, textures, and quality before placing your order.',
  ],
  [
    'Where is Dcorhome based, and do you serve other cities?',
    'Dcorhome serves customers across Karnataka, Kerala, and Tamil Nadu. Contact our team to confirm product availability and delivery options for your city.',
  ],
];


const button =
  'inline-flex min-h-12 items-center justify-center gap-8 bg-[#34563e] px-6 text-sm font-medium text-white transition-colors hover:bg-[#243f2d]';

export default async function HomeBelowHero() {
  const [{ records }, { articles }] = await Promise.all([
    homepageCatalogue(),
    editorialContent(),
  ]);

  const featured = records
    .filter(f => f.active !== false && f.images?.length)
    .slice(0, 5);

  return (
    <>

{/* Exclusive Curtain Deals Banner */}


<section
  aria-labelledby="curtain-deals-heading"
  className="w-full overflow-hidden bg-[#505D81] text-white"
  style={{ fontFamily: "'Manrope', sans-serif" }}
>
  <div className="mx-auto grid w-full items-stretch px-0 md:grid-cols-[22%_78%] lg:grid-cols-[20%_80%] lg:px-[2.5%]">

    {/* Banner Image */}
    <div className="relative min-h-[220px] w-full overflow-hidden md:min-h-[240px] lg:min-h-[200px]">
      <img
        src="/images/9.png"
        alt="Beautiful designer curtains from Dcorhome"
        width={400}
        height={350}
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
    </div>

    {/* Banner Content */}
    <div className="flex min-w-0 flex-col justify-center px-6 py-6 sm:px-8 md:px-10 lg:px-12 lg:py-4 xl:px-[60px]">

      {/* Banner Heading */}
      <h2
        id="curtain-deals-heading"
        className="heading mb-4 mt-0 text-[28px] font-semibold leading-[1.15] tracking-[-0.5px] text-white sm:text-[32px] lg:text-[36px] xl:text-[38px]"
      >
        Exclusive Curtain Deals Inside!
      </h2>

      {/* Banner Description */}
      <div className="mb-5 grid w-full max-w-[1200px] items-start gap-4 md:grid-cols-2 md:gap-6 lg:gap-8">

        {/* Left Description */}
        <p className="m-0 text-[15px] font-normal leading-[1.5] text-white sm:text-[16px]">
          Upgrade your interiors with luxurious, custom
          curtains at unbeatable prices. Don&apos;t miss out
          on elegant designs crafted for lasting beauty
          and comfort.
        </p>

        {/* Right Description */}
        <p className="m-0 text-[15px] font-normal leading-[1.5] text-white sm:text-[16px]">
          Give your home a fresh look with Dcorhome curtains.
          Explore beautiful fabrics, colours, and designs at
          affordable prices to bring warmth, comfort, and style
          to every corner of your home.
        </p>

      </div>

      {/* Banner Buttons */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">

        {/* Get In Touch Button */}
        <Link
          href="/contact"
          className="inline-flex min-h-[38px] min-w-[144px] items-center justify-center border-2 border-solid border-white bg-white px-5 py-2 text-[12px] font-semibold uppercase text-[#505D81] transition-colors duration-200 hover:border-[#E8E9EF] hover:bg-[#E8E9EF]"
        >
          Get in touch
        </Link>

        {/* Contact Us Button */}
        <Link
          href="/contact"
          className="inline-flex min-h-[38px] min-w-[136px] items-center justify-center border-2 border-solid border-white bg-transparent px-5 py-2 text-[12px] font-semibold uppercase text-white transition-colors duration-200 hover:bg-white hover:text-[#505D81]"
        >
          Contact us
        </Link>

      </div>
    </div>
  </div>
</section>




      {/* About Us Section */}
      <Container as="section" className="py-8 md:py-10">
        <div className="grid items-center gap-8 md:grid-cols-2 md:gap-10">
          <img
            src="/images/8.png"
            alt="Dcorhome curtain fabric sample books"
            width={1536}
            height={1024}
            className="h-auto w-full object-contain"
          />


<div style={{ fontFamily: "'Manrope', sans-serif" }}>
  <p className="mb-3 text-xs font-semibold uppercase tracking-[.2em] text-[#53705b]">
    About us
  </p>

  <h2 className="heading mb-5 text-3xl leading-tight md:text-4xl">
    Curtain fabrics for a home that feels like yours.
  </h2>

  <p className="mb-6 text-base font-normal leading-7 text-muted">
    At Dcorhome, we bring style, comfort, and character to your
    interiors with a wide selection of curtain and upholstery
    fabrics. Serving Karnataka, Kerala, and Tamil Nadu, our
    collection includes linen, sheer, silk, velvet, textured
    fabrics, and more. We supply fabrics for curtains, sofa
    covers, chair covers, cushions, and other soft furnishings
    for homes, offices, hotels, and commercial spaces. Whether
    you prefer soft textures, elegant patterns, or rich colours,
    Dcorhome helps you find fabrics that suit your décor and
    everyday needs.
  </p>

  <Link href="/about" className={button}>
    Learn more <ArrowRight size={16} />
  </Link>
</div>
</div>


        


<div className="mt-6 grid gap-8 py-6 text-center md:grid-cols-2 md:gap-12 md:py-8 lg:gap-16">

  {/* Our Mission */}
  <div className="mx-auto max-w-[680px]">
    <h3
      className="mb-3 text-[24px] font-semibold leading-tight text-[#24382E] md:text-[28px]"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      Our{' '}
      <em
        className="font-normal italic text-[#907356]"
        style={{ fontFamily: "'Instrument Serif', serif" }}
      >
        Mission
      </em>
    </h3>

    <p
      className="m-0 text-[14px] font-normal leading-[1.7] text-[#666E61] md:text-[16px]"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      At Dcorhome, our mission is to make beautiful interiors
      affordable with quality curtain and upholstery fabrics.
      We bring variety, reliable service, and timely delivery
      to homes and businesses across Karnataka, Kerala,
      and Tamil Nadu.
    </p>
  </div>

  {/* Our Vision */}
  <div className="mx-auto max-w-[680px]">
    <h3
      className="mb-3 text-[24px] font-semibold leading-tight text-[#24382E] md:text-[28px]"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      Our{' '}
      <em
        className="font-normal italic text-[#907356]"
        style={{ fontFamily: "'Instrument Serif', serif" }}
      >
        Vision
      </em>
    </h3>

    <p
      className="m-0 text-[14px] font-normal leading-[1.7] text-[#666E61] md:text-[16px]"
      style={{ fontFamily: "'Manrope', sans-serif" }}
    >
      To make Dcorhome a trusted name in curtain and upholstery
      fabrics across Karnataka, Kerala, and Tamil Nadu,
      inspiring beautiful spaces through quality,
      thoughtful designs, and honest service.
    </p>
  </div>

</div>

</Container>



      {/* Fabric Collection */}
      <HomeFabricCollection />
      <HomeClientExperiences />

      {/* Explore Curtain Designs */}
      <Container as="section" className="py-8 md:py-10">
        <div className="mb-8 flex items-end justify-between gap-4">
          <h2 className="m-0 text-3xl font-semibold">
            Explore curtain designs
          </h2>

          <Link
            href="/collections"
            className="shrink-0 underline underline-offset-4"
          >
            View all
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {featured.map(fabric => (
            <Link
              href={`/collections/${fabric.slug}`}
              key={fabric.id}
              className="group"
            >
              <div className="aspect-[4/5] overflow-hidden bg-[#eeeae2]">
                <img
                  src={fabric.images[0]}
                  alt={fabric.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>

              <h3 className="mt-3 text-sm font-medium">
                {fabric.name}
              </h3>
            </Link>
          ))}
        </div>
      </Container>

      {/* Find the Right Fabric */}
      <Container as="section" className="pb-6 md:pb-8">
        <div className="grid items-center gap-8 bg-[#eeeae1] md:grid-cols-2">
          <img
            src="/images/10.png"
            alt="Designer curtains in a dining room"
            loading="lazy"
            width={1640}
            height={924}
            className="h-auto w-full object-contain"
          />

          <div className="px-7 pb-9 md:px-10 md:py-10">
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#53705b]">
              Here to help
            </p>

            <h2 className="mb-4 text-3xl font-semibold">
              Let's find the right fabric together.
            </h2>

            <p className="mb-6 leading-7 text-muted">
              Tell us about your space and explore the colours,
              textures and details that matter to you.
            </p>

            <Link href="/contact" className={button}>
              Contact us <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </Container>

      {/* FAQ Section */}
      <section className="bg-[#f7f6f2] py-8 md:py-10">
        <Container>
          <h2 className="mb-9 text-center text-3xl font-semibold text-[#34563e]">
            Good questions.
            <br />
            Thoughtful answers.
          </h2>

          <div className="grid items-start gap-3 md:grid-cols-2">
            {questions.map(([question, answer]) => (
              <details
                key={question}
                className="group border border-solid border-[#c3c9c1] bg-white px-5"
              >
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {question}

                  <Plus
                    size={18}
                    className="shrink-0 transition-transform group-open:rotate-45"
                  />
                </summary>

                <p className="mb-5 leading-7 text-muted">
                  {answer}
                </p>
              </details>
            ))}
          </div>

          <div className="mt-6 text-center">
            <Link
              href="/faq"
              className="underline underline-offset-4"
            >
              View all FAQs
            </Link>
          </div>
        </Container>
      </section>


{/* Our Recent Blog Section */}
<section
  aria-labelledby="recent-blog-heading"
  className="w-full bg-white py-8 md:py-12"
  style={{ fontFamily: "'Manrope', sans-serif" }}
>
  <Container>

    {/* Section Heading */}
    <h2
      id="recent-blog-heading"
      className="heading mb-8 text-center text-[28px] font-semibold leading-tight text-[#243A2E] md:mb-10 md:text-[34px]"
    >
      Our Recent Blog
    </h2>

    {/* Blog Cards */}
    <div className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">

      {articles.slice(0, 3).map((article, index) => {
        const temporaryImages = [
          'https://images.pexels.com/photos/6782480/pexels-photo-6782480.jpeg?auto=compress&cs=tinysrgb&w=1000',
          'https://images.pexels.com/photos/12106036/pexels-photo-12106036.jpeg?auto=compress&cs=tinysrgb&w=1000',
          'https://images.pexels.com/photos/15679399/pexels-photo-15679399.jpeg?auto=compress&cs=tinysrgb&w=1000',
        ];

        const categories = [
          'Curtains',
          'Sheer & Blackout',
          'Fabric & Colours',
        ];

        return (
          <Link
            key={article.slug}
            href={`/inspiration/${article.slug}`}
            className="group flex h-full min-w-0 flex-col overflow-hidden bg-[#EAEAEA] transition-shadow duration-300 hover:shadow-md"
          >

            {/* Blog Image */}
            <div className="aspect-[16/12] w-full overflow-hidden bg-[#E5E2DC]">
              <img
                src={temporaryImages[index] || article.image}
                alt={article.title}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </div>

            {/* Blog Content */}
            <div className="flex flex-1 flex-col px-5 py-5">

              {/* Category */}
              <p className="mb-2 text-[13px] font-medium text-[#B65E43]">
                {categories[index]}
              </p>

              {/* Blog Title */}
              <h3 className="mb-3 text-[19px] font-semibold leading-[1.4] text-[#252D3B] transition-colors group-hover:text-[#34563E] md:text-[21px]">
                {article.title}
              </h3>

              {/* Read More */}
              <span className="mt-auto inline-flex items-center gap-2 pt-2 text-[13px] font-medium text-[#34563E]">
                Read more
                <ArrowRight size={15} />
              </span>

            </div>
          </Link>
        );
      })}

    </div>

    {/* View All Blogs */}
    <div className="mt-7 text-center">
      <Link
        href="/inspiration"
        className="inline-flex items-center gap-3 border-b border-solid border-[#34563E] pb-1 text-sm font-semibold text-[#34563E] transition-colors hover:text-[#505C82]"
      >
        View all blogs
        <ArrowRight size={15} />
      </Link>
    </div>

  </Container>
</section>


      {/* Home Enquiry Section */}
      <section
        aria-labelledby="home-enquiry-heading"
        className={`${contactStyles.section} py-8 text-[#3b2113] md:py-10`}
      >
        <Container className="grid items-center gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16 xl:gap-20">
          <div className="min-w-0">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[.2em] text-[#1c0c05]">
              A personal conversation
            </p>

            <h2
              id="home-enquiry-heading"
              className="m-0 text-3xl font-medium leading-tight md:text-4xl"
            >
              Let&apos;s create something
              <br />

              <em className="font-serif font-normal italic text-[#4b2817]">
                beautiful for your windows.
              </em>
            </h2>
          </div>

          <HomeContactForm />
        </Container>
      </section>
    </>
  );
}
