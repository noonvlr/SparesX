/**
 * Dry-run review of public listing text that contains contact details.
 * Does not modify the database.
 *
 * Usage: npx tsx scripts/review-contact-info.ts
 */
import { connectDB } from "../src/lib/db/connect";
import { Product } from "../src/lib/models/Product";
import { RequestModel } from "../src/lib/models/Request";
import { User } from "../src/lib/models/User";
import {
  containsPublicContactInfo,
  sanitizePublicContactInfo,
} from "../src/lib/privacy/contactInfo";

async function main() {
  await connectDB();

  const products = await Product.find({ status: { $in: ["approved", "pending"] } })
    .select("_id slug name description status")
    .lean();
  const requests = await RequestModel.find({ status: "open" })
    .select("_id name description")
    .lean();
  const users = await User.find({ about: { $nin: [null, ""] } })
    .select("_id about")
    .lean();

  const productHits = products.filter(
    (row) =>
      containsPublicContactInfo(row.name) ||
      containsPublicContactInfo(row.description),
  );
  const requestHits = requests.filter(
    (row) =>
      containsPublicContactInfo(row.name) ||
      containsPublicContactInfo(row.description),
  );
  const profileHits = users.filter((row) => containsPublicContactInfo(row.about));

  console.log(
    JSON.stringify(
      {
        dryRun: true,
        productsScanned: products.length,
        productsWithContactInfo: productHits.length,
        requestsScanned: requests.length,
        requestsWithContactInfo: requestHits.length,
        profilesScanned: users.length,
        profilesWithContactInfo: profileHits.length,
        samples: productHits.slice(0, 20).map((row) => ({
          id: String(row._id),
          slug: row.slug || null,
          status: row.status,
          publicName: sanitizePublicContactInfo(row.name),
          publicDescriptionPreview: sanitizePublicContactInfo(row.description).slice(
            0,
            160,
          ),
        })),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    const { default: mongoose } = await import("mongoose");
    await mongoose.disconnect().catch(() => undefined);
  });
