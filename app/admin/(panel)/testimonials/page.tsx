import TestimonialsEditor from '@/components/admin/TestimonialsEditor';
import { getTestimonials } from '@/lib/cms/public';

export default async function TestimonialsPage() {
  return <TestimonialsEditor initial={await getTestimonials()} />;
}
