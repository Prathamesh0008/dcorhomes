import Container from '@/components/ui/Container';
import FabricCatalogue from '@/components/admin/FabricCatalogue';
import CurtainDesignShowcase from '@/components/design-catalogue/CurtainDesignShowcase';
export default function Page() { return <Container fluid className="space-y-10 py-10"><FabricCatalogue/><CurtainDesignShowcase admin/></Container>; }
