import { notFound } from 'next/navigation';
import ProductEditor from '@/components/admin/ProductEditor';
import { readCms } from '@/lib/cms/store';

export default async function EditProductPage({
  params
}: {
  params: { id: string };
}) {
  const product = (await readCms()).products.find((p) => p.id === params.id);
  if (!product) notFound();
  return <ProductEditor initial={product} />;
}
