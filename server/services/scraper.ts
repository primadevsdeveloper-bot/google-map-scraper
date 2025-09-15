import puppeteer, { Browser, Page } from 'puppeteer';
import { BusinessResult, InsertBusinessResult } from '@shared/schema';

// Type definitions for detailed business data
interface GoogleReview {
  reviewer_name: string;
  review_text: string;
  rating: number | null;
  review_date: string;
  review_id: string | null;
}

interface HourlyData {
  hour: number;
  popularityPercentage: number;
}

interface PopularTime {
  day: string;
  hourlyData: HourlyData[];
}

export interface ScrapingOptions {
  // Search method and terms
  searchMethod: 'search_location' | 'direct_urls' | 'place_ids' | 'coordinates';
  searchTerms: string[];
  location?: string;
  categories?: string[];
  
  // Direct input methods (alternatives to search terms + location)
  directUrls?: string[];
  placeIds?: string[];
  coordinates?: Array<{ lat: number; lng: number; radius?: number }>;
  
  // Result limits and radius
  maxResults?: number;
  searchRadius?: number;
  
  // Feature toggles (matching Apify exactly)
  enableReviews?: boolean;
  enableImages?: boolean;
  enableContactEnrichment?: boolean;
  enableLeadsEnrichment?: boolean;
  enablePersonalData?: boolean;
  
  // Advanced options
  includeNearbyPlaces?: boolean;
  includePeopleAlsoSearch?: boolean;
  includeOpeningHours?: boolean;
  includePopularTimes?: boolean;
  maxReviews?: number;
  reviewsSort?: 'newest' | 'oldest' | 'highest' | 'lowest' | 'most_relevant';
  
  // Hotel specific
  checkInDate?: string;
  checkOutDate?: string;
  
  // Language and region
  language?: string;
  countryCode?: string;
}

export interface ScrapingProgress {
  current: number;
  total: number;
  message: string;
}

export class GoogleMapsScraper {
  private browser: Browser | null = null;
  private page: Page | null = null;

  async initialize(): Promise<void> {
    this.browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-web-security',
      ],
    });
    this.page = await this.browser.newPage();
    
    // Set user agent to avoid detection
    await this.page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    
    // Set viewport
    await this.page.setViewport({ width: 1366, height: 768 });
  }

  getBrowser(): Browser | null {
    return this.browser;
  }

  async scrapeBusinesses(
    options: ScrapingOptions,
    onProgress?: (progress: ScrapingProgress) => void
  ): Promise<InsertBusinessResult[]> {
    if (!this.page) {
      throw new Error('Scraper not initialized');
    }

    const { searchMethod, maxResults = 1000 } = options;
    let results: InsertBusinessResult[] = [];

    switch (searchMethod) {
      case 'search_location':
        results = await this.scrapeBySearchLocation(options, onProgress);
        break;
      case 'direct_urls':
        results = await this.scrapeByDirectUrls(options, onProgress);
        break;
      case 'place_ids':
        results = await this.scrapeByPlaceIds(options, onProgress);
        break;
      case 'coordinates':
        results = await this.scrapeByCoordinates(options, onProgress);
        break;
      case 'customGeolocation':
        results = await this.scrapeByGeoJSON(options, onProgress);
        break;
      default:
        throw new Error(`Unsupported search method: ${searchMethod}`);
    }

    // Remove duplicates based on place ID
    const uniqueResults = this.removeDuplicates(results);
    
    onProgress?.({
      current: 100,
      total: 100,
      message: `Completed! Found ${uniqueResults.length} unique businesses.`,
    });

    return uniqueResults.slice(0, maxResults);
  }

  private async scrapeBySearchLocation(
    options: ScrapingOptions,
    onProgress?: (progress: ScrapingProgress) => void
  ): Promise<InsertBusinessResult[]> {
    const results: InsertBusinessResult[] = [];
    const { searchTerms, location, maxResults = 1000 } = options;
    const errors: { searchTerm: string; error: string }[] = [];

    for (let i = 0; i < searchTerms.length; i++) {
      const searchTerm = searchTerms[i];
      const query = location ? `${searchTerm} ${location}` : searchTerm;
      
      onProgress?.({
        current: i,
        total: searchTerms.length,
        message: `Searching for "${searchTerm}" in ${location || 'all locations'}...`,
      });

      try {
        const businesses = await this.searchSingleTermWithRetry(query, maxResults, options, 3);
        
        // Set the searchString for each business result
        businesses.forEach(business => {
          business.searchString = query;
        });
        
        results.push(...businesses);
        
        // Add delay between searches to avoid rate limiting
        await this.delay(2000);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`Error scraping "${searchTerm}":`, errorMessage);
        errors.push({ searchTerm, error: errorMessage });
        
        onProgress?.({
          current: i + 1,
          total: searchTerms.length,
          message: `Failed to scrape "${searchTerm}", continuing with next term...`,
        });
      }
    }

    if (errors.length > 0) {
      console.warn(`Completed with ${errors.length} search term errors:`, errors);
    }

    return results;
  }

  private async scrapeByDirectUrls(
    options: ScrapingOptions,
    onProgress?: (progress: ScrapingProgress) => void
  ): Promise<InsertBusinessResult[]> {
    const results: InsertBusinessResult[] = [];
    const { directUrls = [] } = options;

    for (let i = 0; i < directUrls.length; i++) {
      const url = directUrls[i];
      
      onProgress?.({
        current: i,
        total: directUrls.length,
        message: `Scraping direct URL: ${url.substring(0, 50)}...`,
      });

      try {
        const businessData = await this.scrapeDirectUrl(url);
        if (businessData) {
          businessData.searchString = `Direct URL: ${url}`;
          results.push(businessData);
        }
        
        await this.delay(2000);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`Error scraping URL "${url}":`, errorMessage);
      }
    }

    return results;
  }

  private async scrapeByPlaceIds(
    options: ScrapingOptions,
    onProgress?: (progress: ScrapingProgress) => void
  ): Promise<InsertBusinessResult[]> {
    const results: InsertBusinessResult[] = [];
    const { placeIds = [] } = options;

    for (let i = 0; i < placeIds.length; i++) {
      const placeId = placeIds[i];
      
      onProgress?.({
        current: i,
        total: placeIds.length,
        message: `Scraping Place ID: ${placeId}...`,
      });

      try {
        const businessData = await this.scrapeByPlaceId(placeId);
        if (businessData) {
          businessData.searchString = `Direct Place ID: ${placeId}`;
          results.push(businessData);
        }
        
        await this.delay(2000);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`Error scraping Place ID "${placeId}":`, errorMessage);
      }
    }

    return results;
  }

  private async scrapeByCoordinates(
    options: ScrapingOptions,
    onProgress?: (progress: ScrapingProgress) => void
  ): Promise<InsertBusinessResult[]> {
    const results: InsertBusinessResult[] = [];
    const { coordinates = [], searchTerms } = options;

    for (let i = 0; i < coordinates.length; i++) {
      const coord = coordinates[i];
      
      onProgress?.({
        current: i,
        total: coordinates.length,
        message: `Searching coordinates: ${coord.lat}, ${coord.lng}...`,
      });

      try {
        for (const searchTerm of searchTerms) {
          const query = `${searchTerm} near ${coord.lat}, ${coord.lng}`;
          const businesses = await this.searchSingleTermWithRetry(query, options.maxResults || 1000, options, 3);
          
          businesses.forEach(business => {
            business.searchString = `Coordinates: ${coord.lat}, ${coord.lng} - ${searchTerm}`;
          });
          
          results.push(...businesses);
          await this.delay(1000);
        }
        
        await this.delay(2000);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`Error scraping coordinates "${coord.lat}, ${coord.lng}":`, errorMessage);
      }
    }

    return results;
  }

  private async searchSingleTermWithRetry(query: string, maxResults: number, options: ScrapingOptions, maxRetries: number = 3): Promise<InsertBusinessResult[]> {
    let lastError: Error | null = null;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.searchSingleTerm(query, maxResults, options);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown error');
        console.warn(`Attempt ${attempt}/${maxRetries} failed for "${query}": ${lastError.message}`);
        
        if (attempt < maxRetries) {
          // Exponential backoff: wait longer between retries
          const waitTime = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
          console.log(`Retrying in ${waitTime}ms...`);
          await this.delay(waitTime);
        }
      }
    }
    
    throw lastError || new Error(`Failed to scrape "${query}" after ${maxRetries} attempts`);
  }

  private async searchSingleTerm(query: string, maxResults: number, options: ScrapingOptions): Promise<InsertBusinessResult[]> {
    if (!this.page) throw new Error('Page not initialized');

    // --- 1. Initial Search and Grid Setup ---
    const initialSearchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    await this.page.goto(initialSearchUrl, { waitUntil: 'networkidle2', timeout: 45000 });
    
    // It's crucial to handle consent dialogs right after the first navigation
    await this.handleConsentDialog();

    const redirectedUrl = this.page.url();
    const zoom = this.getUrlZoom(redirectedUrl);
    const latLngMatch = redirectedUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);

    if (!latLngMatch) {
      console.warn("Could not extract coordinates from URL, falling back to simple scroll.");
      // Fallback to the old method if we can't get coordinates
      return this.scrapeByScrolling(query, maxResults, options);
    }

    const [, lat, lng] = latLngMatch.map(parseFloat);
    const gridPoints = await this.getGridPoints(lat, lng, zoom);
    const allBusinesses = new Map<string, InsertBusinessResult>();

    // --- 2. Iterate Through Grid Points ---
    for (const point of gridPoints) {
      if (allBusinesses.size >= maxResults) break;

      const gridSearchUrl = `https://www.google.com/maps/search/${encodeURIComponent(options.searchTerms.join(','))}/@${point.lat},${point.lng},${zoom}z`;

      try {
        await this.page.goto(gridSearchUrl, { waitUntil: 'networkidle2', timeout: 30000 });
        
        // Wait for results to load
        await this.page.waitForFunction(() => document.querySelector('div[role="feed"]')?.childElementCount > 0, { timeout: 15000 });
        
        const businessesOnPage = await this.scrapeByScrolling(query, maxResults, options, true); // `true` for isGridSearch
        
        businessesOnPage.forEach(business => {
          if (business.placeId && !allBusinesses.has(business.placeId)) {
            allBusinesses.set(business.placeId, business);
          }
        });

      } catch (error) {
        console.warn(`Could not scrape grid point ${point.lat},${point.lng}:`, error);
        continue;
      }
    }

    return Array.from(allBusinesses.values());
  }

  private async extractBusinessData(): Promise<InsertBusinessResult[]> {
    if (!this.page) throw new Error('Page not initialized');

    return await this.page.evaluate(() => {
      const businesses: any[] = [];
      
      // Use anchor-based extraction strategy
      const feed = document.querySelector('div[role="feed"]');
      if (!feed) {
        console.warn('Feed not found, falling back to pane');
        return businesses;
      }
      
      // Find all anchor elements within the feed
      const anchors = feed.querySelectorAll('a.hfpxzc, a[href*="/maps/place/"]');
      
      anchors.forEach((anchor, index) => {
        try {
          // Get the business card container
          const card = anchor.closest('[role="article"]') || anchor.parentElement;
          if (!card) return;

          // Extract title from aria-label first (most reliable), fallback to visible text
          let title = anchor.getAttribute('aria-label') || '';
          
          if (!title) {
            // Try multiple title selectors within the card
            const titleSelectors = ['.qBF1Pd', 'h1', 'h2', 'h3', '[class*="title"]', '[class*="name"]'];
            for (const selector of titleSelectors) {
              const titleElement = card.querySelector(selector);
              if (titleElement && titleElement.textContent?.trim()) {
                title = titleElement.textContent.trim();
                break;
              }
            }
          }

          // Extract href for place ID and coordinate extraction
          const href = anchor.getAttribute('href') || '';

          // Extract place ID using multiple patterns
          let placeId = '';
          if (href) {
            const patterns = [
              /!1s([^!&\?#]+)/,           // Original Google format: !1s<place_id>
              /place_id:([^&\?#]+)/,      // place_id parameter
              /place\/([^\/&\?#]+)/,      // /place/<place_id>
              /local\/([^\/&\?#]+)/,      // /local/<place_id>
              /data=([^&\?#]+)/,          // data parameter
              /ludocid=([^&\?#]+)/,       // ludocid parameter
              /cid=([^&\?#]+)/            // cid parameter
            ];
            
            for (const pattern of patterns) {
              const match = href.match(pattern);
              if (match && match[1]) {
                placeId = decodeURIComponent(match[1]);
                break;
              }
            }
            
            // Fallback: use href as ID if no pattern matches
            if (!placeId) {
              placeId = href;
            }
          }

          // Skip if no essential data is found
          if (!title || !placeId) {
            return;
          }

          // Extract rating with multiple fallback selectors
          let totalScore = null;
          const ratingSelectors = ['.MW4etd', '[role="img"][aria-label*="stars"]', '[class*="rating"]', '[class*="score"]'];
          for (const selector of ratingSelectors) {
            const ratingElement = card.querySelector(selector);
            if (ratingElement) {
              const ratingText = ratingElement.textContent?.trim() || ratingElement.getAttribute('aria-label') || '';
              const ratingMatch = ratingText.match(/(\d+\.?\d*)/);
              if (ratingMatch) {
                totalScore = parseFloat(ratingMatch[1]);
                break;
              }
            }
          }

          // Extract review count with multiple fallback selectors
          let reviewsCount = 0;
          const reviewSelectors = ['.UY7F9', '[class*="review"]', '[aria-label*="review"]'];
          for (const selector of reviewSelectors) {
            const reviewElement = card.querySelector(selector);
            if (reviewElement) {
              const reviewText = reviewElement.textContent?.trim() || reviewElement.getAttribute('aria-label') || '';
              const reviewMatch = reviewText.match(/\(?(\d+(?:,\d+)*)\)?/); // Handle numbers with commas
              if (reviewMatch) {
                reviewsCount = parseInt(reviewMatch[1].replace(/,/g, ''));
                break;
              }
            }
          }

          // Extract category and address from info elements
          let categoryName = '';
          let address = '';
          const infoSelectors = ['.W4Efsd', '[class*="info"]', '[class*="detail"]'];
          for (const selector of infoSelectors) {
            const infoElement = card.querySelector(selector);
            if (infoElement) {
              const infoText = infoElement.textContent?.trim() || '';
              // Split by middle dot (·) to separate category and address
              const parts = infoText.split('·').map(part => part.trim());
              if (parts.length >= 1) {
                categoryName = parts[0];
              }
              if (parts.length >= 2) {
                address = parts.slice(1).join(', ');
              }
              break;
            }
          }

          // Extract location coordinates
          let locationData = null;
          const coordinateMatch = href.match(/!3d([-\d.]+)!4d([-\d.]+)/);
          if (coordinateMatch) {
            locationData = {
              lat: parseFloat(coordinateMatch[1]),
              lng: parseFloat(coordinateMatch[2])
            };
          }

          // Extract CID and FID from URL
          const cidMatch = href.match(/!1m1!1s([^!]+)/);
          const cid = cidMatch ? cidMatch[1] : null;

          const fidMatch = href.match(/!2m1!1s([^!]+)/);
          const fid = fidMatch ? fidMatch[1] : null;

          // Check for advertisements
          const isAdvertisement = card.querySelector('[aria-label*="Sponsored"], [data-sponsored], [class*="ad"]') !== null;

          // Extract price level indicators
          let price = null;
          const priceElements = card.querySelectorAll('[aria-label*="$"], [class*="price"]');
          if (priceElements.length > 0) {
            const priceText = Array.from(priceElements)
              .map(el => el.getAttribute('aria-label') || el.textContent || '')
              .join('');
            const dollarSigns = (priceText.match(/\$/g) || []).length;
            if (dollarSigns > 0) {
              price = '$'.repeat(dollarSigns);
            }
          }

          businesses.push({
            jobId: '', // Will be set by the caller
            
            // Search metadata
            rank: index + 1,
            searchString: null, // Will be set by caller
            searchPageUrl: window.location.href,
            searchPageLoadedUrl: window.location.href,
            isAdvertisement,
            
            // Basic business info
            title,
            subTitle: null,
            description: null,
            categoryName: categoryName || null,
            
            // Address and location
            address: address || null,
            neighborhood: null,
            street: null,
            city: null,
            postalCode: null,
            state: null,
            countryCode: null,
            location: locationData,
            plusCode: null,
            locatedIn: null,
            
            // Contact information
            website: null,
            phone: null,
            phoneUnformatted: null,
            
            // Google IDs
            placeId,
            fid,
            cid,
            
            // Reviews and ratings
            totalScore,
            reviewsCount,
            reviewsDistribution: null,
            reviewsTags: null,
            gadReviews: null,
            gReviews: null,
            
            // Categories and classification
            categories: categoryName ? [categoryName] : [],
            price,
            
            // Hours and status
            openingHours: null,
            permanentlyClosed: false,
            temporarilyClosed: false,
            
            // Media
            imagesCount: 0,
            imageCategories: [],
            
            // Hotel-specific fields
            hotelStars: null,
            hotelDescription: null,
            checkInDate: null,
            checkOutDate: null,
            similarHotelsNearby: null,
            
            // Food and dining
            menu: null,
            reserveTableUrl: null,
            googleFoodUrl: null,
            
            // Related content
            peopleAlsoSearch: null,
            nearbyPlaces: null,
            additionalInfo: null,
          });
          
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown extraction error';
          console.error(`Error extracting business data for anchor ${index}:`, errorMessage);
          
          // Try to extract at least the title for debugging purposes
          try {
            const fallbackTitle = anchor.textContent?.trim() || anchor.getAttribute('aria-label') || 'Unknown Business';
            console.warn(`Failed to extract data for business: ${fallbackTitle.slice(0, 50)}...`);
          } catch (fallbackError) {
            console.warn(`Failed to extract data for business at index ${index}`);
          }
        }
      });

      console.log(`Extracted ${businesses.length} businesses from ${anchors.length} anchors`);
      return businesses;
    });
  }

  async getBusinessDetails(placeId: string, options?: ScrapingOptions): Promise<Partial<InsertBusinessResult>> {
    if (!this.page) throw new Error('Page not initialized');

    const detailsUrl = `https://www.google.com/maps/place/?q=place_id:${placeId}`;
    await this.page.goto(detailsUrl, { waitUntil: 'networkidle2' });

    // Click on the "All" photos button to load image data
    if (options?.enableImages) {
        try {
            const allPhotosButton = await this.page.$('button[aria-label*="All photos"]');
            if (allPhotosButton) {
                await allPhotosButton.click();
                await this.page.waitForNavigation({ waitUntil: 'networkidle2' });
                // Go back to the main details page
                await this.page.goBack({ waitUntil: 'networkidle2' });
            }
        } catch (e) {
            console.warn('Could not click "All photos" button or it does not exist.');
        }
    }

    const details = await this.page.evaluate((opts) => {
        const getText = (el: Element | null, selector: string) => el?.querySelector(selector)?.textContent?.trim() || null;
        const getAttribute = (el: Element | null, selector: string, attr: string) => el?.querySelector(selector)?.getAttribute(attr) || null;

        const mainContainer = document.body;
        const details: any = {};

        // Basic contact info
        details.phone = getText(mainContainer, 'button[data-item-id*="phone"]');
        details.website = getText(mainContainer, 'a[data-item-id="authority"]');
        details.address = getText(mainContainer, 'button[data-item-id="address"]');
        details.description = mainContainer.querySelector('.PYvSYb')?.textContent?.trim();

        // Opening Hours
        const hoursButton = mainContainer.querySelector('[data-item-id*="oh"] button[aria-expanded]');
        if (hoursButton) {
            const hoursData: { day: string, hours: string }[] = [];
            const rows = mainContainer.querySelectorAll('.y0A6uc');
            rows.forEach(row => {
                const day = row.querySelector('.ylH6lf')?.textContent?.trim();
                const hours = row.querySelector('.mxS6k_l1_1_1')?.textContent?.trim();
                if (day && hours) {
                    hoursData.push({ day, hours });
                }
            });
            details.openingHours = hoursData;
        }

        // Services & more (additionalInfo)
        const additionalInfo: any = {};
        const infoSections = mainContainer.querySelectorAll('.iP2t7d');
        infoSections.forEach(section => {
            const title = section.querySelector('.iL3Qke')?.textContent?.trim();
            if (title) {
                const items: any[] = [];
                section.querySelectorAll('.b3v35d').forEach(item => {
                    const itemName = item.textContent?.trim();
                    const isAvailable = !item.querySelector('.Hk4XGb'); // Check for 'Not available' icon
                    if (itemName) {
                        items.push({ [itemName]: isAvailable });
                    }
                });
                additionalInfo[title] = items;
            }
        });
        details.additionalInfo = additionalInfo;
        
        // Hotel specific data
        details.hotelStars = getText(mainContainer, '.Yl5Udc');
        
        // "People also search for"
        const peopleAlsoSearch: any[] = [];
        const relatedSearchesContainer = mainContainer.querySelector('.see-more-container');
        if (relatedSearchesContainer) {
            relatedSearchesContainer.querySelectorAll('.Y1j9w').forEach(item => {
                peopleAlsoSearch.push({
                    title: getText(item, '.fontHeadlineSmall'),
                    totalScore: parseFloat(getText(item, '.MW4etd') || '0'),
                    reviewsCount: parseInt(getText(item, '.UY7F9')?.replace(/[\(\),]/g, '') || '0'),
                });
            });
        }
        details.peopleAlsoSearch = peopleAlsoSearch;
        
        // Review Tags
        const reviewsTags: any[] = [];
        mainContainer.querySelectorAll('.e2moi').forEach(tag => {
            const title = tag.textContent?.trim().split(' ')[0];
            const count = parseInt(tag.textContent?.trim().split(' ')[1] || '0');
            if (title && count) {
                reviewsTags.push({ title, count });
            }
        });
        details.reviewsTags = reviewsTags;

        // Image URLs
        const images: any[] = [];
        mainContainer.querySelectorAll('button[jsaction*="pane.heroHeaderImage.click"] img').forEach(img => {
            const url = img.getAttribute('src');
            if (url) {
                images.push({ imageUrl: url.replace(/=w\d+-h\d+/, '=w1920-h1080') });
            }
        });
        details.images = images;

        return details;
    }, options);


    // --- Reviews (handled outside evaluate for scrolling) ---
    if (options?.enableReviews) {
        details.gReviews = await this.scrapeReviews(options.maxReviews || 100);
    }

    return details;
  }

  private async scrapeDirectUrl(url: string): Promise<InsertBusinessResult | null> {
    if (!this.page) throw new Error('Page not initialized');

    try {
      await this.page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
      await this.delay(3000);

      // Extract place ID from URL for detailed extraction
      const placeIdMatch = url.match(/place_id[=:]([^&\?#]+)|!1s([^!&\?#]+)/);
      const placeId = placeIdMatch ? (placeIdMatch[1] || placeIdMatch[2]) : '';

      if (!placeId) {
        throw new Error('Could not extract place ID from URL');
      }

      // Use the detailed extraction method
      const businessDetails = await this.getBusinessDetails(placeId);

      // Extract basic info from the current page
      const basicInfo = await this.page.evaluate(() => {
        const title = document.querySelector('[data-attrid="title"] span, h1')?.textContent?.trim() || '';
        const address = document.querySelector('[data-attrid="kc:/location/location:address"]')?.textContent?.trim() || '';
        const phone = document.querySelector('[data-attrid="kc:/location/location:phone"]')?.textContent?.trim() || '';

        return { title, address, phone };
      });

      return {
        jobId: '',
        searchString: `Direct URL: ${url}`,
        rank: 1,
        searchPageUrl: url,
        searchPageLoadedUrl: url,
        isAdvertisement: false,
        title: basicInfo.title || businessDetails.title || 'Unknown Business',
        subTitle: null,
        description: null,
        categoryName: null,
        address: basicInfo.address || businessDetails.address || null,
        neighborhood: businessDetails.neighborhood || null,
        street: businessDetails.street || null,
        city: businessDetails.city || null,
        postalCode: businessDetails.postalCode || null,
        state: businessDetails.state || null,
        countryCode: null,
        location: businessDetails.location || null,
        plusCode: businessDetails.plusCode || null,
        locatedIn: null,
        website: businessDetails.website || null,
        phone: basicInfo.phone || businessDetails.phone || null,
        phoneUnformatted: businessDetails.phoneUnformatted || null,
        placeId,
        fid: null,
        cid: null,
        totalScore: businessDetails.totalScore || null,
        reviewsCount: businessDetails.reviewsCount || 0,
        reviewsDistribution: businessDetails.reviewsDistribution || null,
        reviewsTags: null,
        gadReviews: null,
        gReviews: businessDetails.gReviews || null,
        categories: [],
        price: null,
        openingHours: businessDetails.openingHours || null,
        permanentlyClosed: false,
        temporarilyClosed: false,
        imagesCount: 0,
        imageCategories: [],
        hotelStars: null,
        hotelDescription: null,
        checkInDate: null,
        checkOutDate: null,
        similarHotelsNearby: null,
        menu: null,
        reserveTableUrl: null,
        googleFoodUrl: null,
        peopleAlsoSearch: null,
        nearbyPlaces: null,
        additionalInfo: null,
      };
    } catch (error) {
      console.error(`Error scraping direct URL ${url}:`, error);
      return null;
    }
  }

  private async scrapeByPlaceId(placeId: string): Promise<InsertBusinessResult | null> {
    if (!this.page) throw new Error('Page not initialized');

    try {
      // Navigate directly to the place using place ID
      const placeUrl = `https://www.google.com/maps/place/?q=place_id:${placeId}`;
      await this.page.goto(placeUrl, { waitUntil: 'networkidle2', timeout: 30000 });
      await this.delay(3000);

      // Get detailed business information
      const details = await this.getBusinessDetails(placeId);

      // Extract additional information from the main page
      const pageInfo = await this.page.evaluate(() => {
        const title = document.querySelector('[data-attrid="title"] span, h1')?.textContent?.trim() || '';
        const address = document.querySelector('[data-attrid="kc:/location/location:address"]')?.textContent?.trim() || '';

        // Extract coordinates if available
        let location = null;
        const currentUrl = window.location.href;
        const coordMatch = currentUrl.match(/!3d([-\d.]+)!4d([-\d.]+)/);
        if (coordMatch) {
          location = {
            lat: parseFloat(coordMatch[1]),
            lng: parseFloat(coordMatch[2])
          };
        }

        return { title, address, location };
      });

      return {
        jobId: '',
        searchString: `Direct Place ID: ${placeId}`,
        rank: 1,
        searchPageUrl: `https://www.google.com/maps/place/?q=place_id:${placeId}`,
        searchPageLoadedUrl: `https://www.google.com/maps/place/?q=place_id:${placeId}`,
        isAdvertisement: false,
        title: pageInfo.title || details.title || 'Unknown Business',
        subTitle: null,
        description: null,
        categoryName: null,
        address: pageInfo.address || details.address || null,
        neighborhood: details.neighborhood || null,
        street: details.street || null,
        city: details.city || null,
        postalCode: details.postalCode || null,
        state: details.state || null,
        countryCode: null,
        location: pageInfo.location || details.location || null,
        plusCode: details.plusCode || null,
        locatedIn: null,
        website: details.website || null,
        phone: details.phone || null,
        phoneUnformatted: details.phoneUnformatted || null,
        placeId,
        fid: null,
        cid: null,
        totalScore: details.totalScore || null,
        reviewsCount: details.reviewsCount || 0,
        reviewsDistribution: details.reviewsDistribution || null,
        reviewsTags: null,
        gadReviews: null,
        gReviews: details.gReviews || null,
        categories: [],
        price: null,
        openingHours: details.openingHours || null,
        permanentlyClosed: false,
        temporarilyClosed: false,
        imagesCount: 0,
        imageCategories: [],
        hotelStars: null,
        hotelDescription: null,
        checkInDate: null,
        checkOutDate: null,
        similarHotelsNearby: null,
        menu: null,
        reserveTableUrl: null,
        googleFoodUrl: null,
        peopleAlsoSearch: null,
        nearbyPlaces: null,
        additionalInfo: null,
      };
    } catch (error) {
      console.error(`Error scraping Place ID ${placeId}:`, error);
      return null;
    }
  }

  private removeDuplicates(businesses: InsertBusinessResult[]): InsertBusinessResult[] {
    const seen = new Set<string>();
    return businesses.filter((business) => {
      if (seen.has(business.placeId || '')) {
        return false;
      }
      seen.add(business.placeId || '');
      return true;
    });
  }

  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }
}
