import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, decimal, boolean, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const scrapingJobs = pgTable("scraping_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  searchTerms: text("search_terms").array().notNull(),
  location: text("location"),
  categories: text("categories").array().default([]),
  searchMethod: text("search_method").notNull().default("search_location"),
  maxResults: integer("max_results").default(1000),
  searchRadius: integer("search_radius").default(10),
  enableContactEnrichment: boolean("enable_contact_enrichment").default(true),
  enableLeadsEnrichment: boolean("enable_leads_enrichment").default(false),
  enableReviews: boolean("enable_reviews").default(true),
  enableImages: boolean("enable_images").default(false),
  includeNearbyPlaces: boolean("include_nearby_places").default(true),
  includePeopleAlsoSearch: boolean("include_people_also_search").default(true),
  includeOpeningHours: boolean("include_opening_hours").default(true),
  includePopularTimes: boolean("include_popular_times").default(false),
  maxReviews: integer("max_reviews").default(50),
  reviewsSort: text("reviews_sort").default("most_relevant"),
  language: text("language").default("en"),
  countryCode: text("country_code").default("US"),
  status: text("status").notNull().default("pending"),
  progress: integer("progress").default(0),
  totalFound: integer("total_found").default(0),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`),
  completedAt: timestamp("completed_at"),
});

export const businessResults = pgTable("business_results", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  jobId: varchar("job_id").notNull().references(() => scrapingJobs.id),
  
  // Search metadata fields (matching Apify exactly)
  searchString: text("search_string"), // The search query that found this business
  rank: integer("rank"), // Position in search results
  searchPageUrl: text("search_page_url"), // URL of the search page
  searchPageLoadedUrl: text("search_page_loaded_url"), // Final loaded URL after redirects
  isAdvertisement: boolean("is_advertisement").default(false), // Whether this is a sponsored result
  
  // Basic business info
  title: text("title").notNull(),
  subTitle: text("sub_title"), // Renamed from subtitle to match Apify exactly
  description: text("description"), // Business description
  categoryName: text("category_name"),
  
  // Address and location
  address: text("address"),
  neighborhood: text("neighborhood"),
  street: text("street"),
  city: text("city"),
  postalCode: text("postal_code"),
  state: text("state"),
  countryCode: text("country_code"),
  location: jsonb("location"),
  plusCode: text("plus_code"),
  locatedIn: text("located_in"), // What the business is located in (mall, building, etc.)
  
  // Contact information
  website: text("website"),
  phone: text("phone"),
  phoneUnformatted: text("phone_unformatted"),
  
  // Google IDs and identifiers
  placeId: text("place_id"),
  fid: text("fid"), // Facebook ID
  cid: text("cid"), // Company/Customer ID
  
  // Reviews and ratings
  totalScore: decimal("total_score", { precision: 2, scale: 1 }),
  reviewsCount: integer("reviews_count"),
  reviewsDistribution: jsonb("reviews_distribution"),
  reviewsTags: jsonb("reviews_tags"),
  gadReviews: jsonb("gad_reviews"), // Google Ads reviews
  gReviews: jsonb("g_reviews"), // Detailed Google reviews data
  
  // Categories and classification
  categories: text("categories").array().default([]),
  price: text("price"),
  
  // Hours and status
  openingHours: jsonb("opening_hours"),
  permanentlyClosed: boolean("permanently_closed").default(false),
  temporarilyClosed: boolean("temporarily_closed").default(false),
  
  // Media and images
  imagesCount: integer("images_count").default(0),
  imageCategories: text("image_categories").array().default([]),
  
  // Hotel-specific fields
  hotelStars: integer("hotel_stars"), // Hotel star rating
  hotelDescription: text("hotel_description"), // Hotel description
  checkInDate: text("check_in_date"), // Check-in date for hotels
  checkOutDate: text("check_out_date"), // Check-out date for hotels
  similarHotelsNearby: jsonb("similar_hotels_nearby"), // Similar hotels data
  
  // Food and dining
  menu: text("menu"), // Menu URL if available
  reserveTableUrl: text("reserve_table_url"), // Reservation URL
  googleFoodUrl: text("google_food_url"), // Google Food URL
  
  // Related content
  peopleAlsoSearch: jsonb("people_also_search"),
  nearbyPlaces: jsonb("nearby_places"), // Nearby places data
  additionalInfo: jsonb("additional_info"),
  
  scrapedAt: timestamp("scraped_at").default(sql`CURRENT_TIMESTAMP`),
});

export const contactEnrichment = pgTable("contact_enrichment", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").notNull().references(() => businessResults.id),
  title: text("title").notNull(),
  instagrams: text("instagrams").array().default([]),
  facebooks: text("facebooks").array().default([]),
  linkedIns: text("linked_ins").array().default([]),
  youtubes: text("youtubes").array().default([]),
  tiktoks: text("tiktoks").array().default([]),
  twitters: text("twitters").array().default([]),
  pinterests: text("pinterests").array().default([]),
  emails: text("emails").array().default([]),
  additionalPhones: text("additional_phones").array().default([]),
});

export const leadsEnrichment = pgTable("leads_enrichment", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  businessId: varchar("business_id").notNull().references(() => businessResults.id),
  personId: text("person_id"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  fullName: text("full_name"),
  linkedinProfile: text("linkedin_profile"),
  email: text("email"),
  mobileNumber: text("mobile_number"),
  headline: text("headline"),
  jobTitle: text("job_title"),
  department: text("department").array().default([]),
  industry: text("industry"),
  seniority: text("seniority").array().default([]),
  city: text("city"),
  state: text("state"),
  country: text("country"),
  photoUrl: text("photo_url"),
  companyId: text("company_id"),
  companyName: text("company_name"),
  companyWebsite: text("company_website"),
  companySize: text("company_size"),
  companyLinkedin: text("company_linkedin"),
  twitter: text("twitter"),
  companyCity: text("company_city"),
  companyState: text("company_state"),
  companyCountry: text("company_country"),
  companyPhoneNumber: text("company_phone_number"),
});

export const insertScrapingJobSchema = createInsertSchema(scrapingJobs).omit({
  id: true,
  createdAt: true,
  completedAt: true,
});

export const insertBusinessResultSchema = createInsertSchema(businessResults).omit({
  id: true,
  scrapedAt: true,
});

export const insertContactEnrichmentSchema = createInsertSchema(contactEnrichment).omit({
  id: true,
});

export const insertLeadsEnrichmentSchema = createInsertSchema(leadsEnrichment).omit({
  id: true,
});

export type ScrapingJob = typeof scrapingJobs.$inferSelect;
export type InsertScrapingJob = z.infer<typeof insertScrapingJobSchema>;
export type BusinessResult = typeof businessResults.$inferSelect;
export type InsertBusinessResult = z.infer<typeof insertBusinessResultSchema>;
export type ContactEnrichment = typeof contactEnrichment.$inferSelect;
export type InsertContactEnrichment = z.infer<typeof insertContactEnrichmentSchema>;
export type LeadsEnrichment = typeof leadsEnrichment.$inferSelect;
export type InsertLeadsEnrichment = z.infer<typeof insertLeadsEnrichmentSchema>;

// Export formats
export type ExportFormat = "json" | "csv" | "excel";

// Search methods
export const SearchMethods = {
  SEARCH_LOCATION: "search_location",
  DIRECT_URLS: "direct_urls", 
  PLACE_IDS: "place_ids",
  COORDINATES: "coordinates",
} as const;

export type SearchMethod = typeof SearchMethods[keyof typeof SearchMethods];

// Job statuses
export const JobStatuses = {
  PENDING: "pending",
  RUNNING: "running",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
} as const;

export type JobStatus = typeof JobStatuses[keyof typeof JobStatuses];
