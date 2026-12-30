import Container from '@/components/ui/Container';
import HomeContactForm from './HomeContactForm';
import contactStyles from './HomeContact.module.css';

export default function HomeEnquiry() {
  return (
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
  );
}
