
import Container from "@/components/ui/Container";
import ClientTestimonialsSlider from "./ClientTestimonialsSlider";

export default function HomeClientExperiences() {
  return (
    <section
      aria-labelledby="home-client-experiences"
      className="w-full bg-[#F5F2EB] py-6 md:py-9"
    >
      <Container>

        <h2
          id="home-client-experiences"
          className="heading mb-5 text-center text-[26px] font-semibold leading-tight text-[#243A2E] md:mb-6 md:text-[32px]"
        >
          Client Experiences
        </h2>

        <div className="mx-auto w-full max-w-[850px] px-2 sm:px-6 md:px-8">
          <ClientTestimonialsSlider />
        </div>

      </Container>
    </section>
  );
}
