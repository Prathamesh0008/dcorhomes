import Container from "@/components/ui/Container";

export default function HomeMissionVision() {
  return (
    <section className="mt-6 grid w-full content-center bg-[#ACBDAF] py-16 md:py-20 lg:min-h-[400px] lg:py-24">
      <Container className="grid items-center gap-8 text-center md:grid-cols-2 md:gap-12 lg:gap-16">

        {/* Our Mission */}
        <div className="mx-auto max-w-[680px]">
          <h3
            className="mb-3 text-[32px] font-bold leading-tight text-[#24382E] md:text-[36px] lg:text-[40px]"
            style={{ fontFamily: "'Manrope', sans-serif" }}
          >
            Our{' '}
            <em
              className="font-bold italic text-[#907356]"
              style={{ fontFamily: "'Instrument Serif', serif" }}
            >
              Mission
            </em>
          </h3>

          <p
            className="m-0 text-[18px] font-medium leading-[1.8] text-[#666E61] md:text-[19px] lg:text-[20px]"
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
            className="mb-3 text-[32px] font-bold leading-tight text-[#24382E] md:text-[36px] lg:text-[40px]"
            style={{ fontFamily: "'Manrope', sans-serif" }}
          >
            Our{' '}
            <em
              className="font-bold italic text-[#907356]"
              style={{ fontFamily: "'Instrument Serif', serif" }}
            >
              Vision
            </em>
          </h3>

          <p
            className="m-0 text-[18px] font-medium leading-[1.8] text-[#666E61] md:text-[19px] lg:text-[20px]"
            style={{ fontFamily: "'Manrope', sans-serif" }}
          >
            To make Dcorhome a trusted name in curtain and upholstery
            fabrics across Karnataka, Kerala, and Tamil Nadu,
            inspiring beautiful spaces through quality,
            thoughtful designs, and honest service.
          </p>
        </div>

      </Container>
    </section>
  );
}
