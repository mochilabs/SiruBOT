import Container from "@/components/container";
import { ServersPageSkeleton } from "@/components/servers/servers-page-skeleton";

export default function ServersLoading() {
	return (
		<Container>
			<ServersPageSkeleton />
		</Container>
	);
}
