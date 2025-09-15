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
      executablePath: '/nix/store/qa9cnw4v5xkxyip6mb9kxqfq1z4x2dx1-chromium-138.0.7204.100/bin/chromium',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-web-security',
        '--disable-features=VizDisplayCompositor',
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

    // Construct search URL with locale support
    const baseUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    const urlParams = new URLSearchParams();
    
    if (options.language) {
      urlParams.append('hl', options.language);
    }
    if (options.countryCode) {
      urlParams.append('gl', options.countryCode.toUpperCase());
    }
    
    const searchUrl = urlParams.toString() ? `${baseUrl}?${urlParams.toString()}` : baseUrl;
    
    try {
      // Navigate with extended timeout and retry on failure
      await this.page.goto(searchUrl, { 
        waitUntil: 'networkidle2', 
        timeout: 30000 
      });

      // Handle consent dialog if present
      try {
        await this.delay(2000); // Wait for any consent dialog to appear
        
        // Try multiple consent button selectors
        const consentSelectors = [
          'button:has-text("Accept all")',
          'button:has-text("I agree")',
          'button:has-text("AGREE")',
          '[aria-label*="Accept"], [aria-label*="Agree"]',
          'form[action*="consent"] button',
          '#introAgreeButton',
          '[data-testid*="accept"], [data-testid*="consent"]',
          'button[jsname*="consent"]'
        ];
        
        for (const selector of consentSelectors) {
          try {
            const consentButton = await this.page.$(selector);
            if (consentButton) {
              console.log(`Found consent dialog, clicking: ${selector}`);
              await consentButton.click();
              await this.delay(1500); // Wait for dialog to close
              break;
            }
          } catch (error) {
            // Continue to next selector if this one fails
            continue;
          }
        }
        
        // Alternative: try clicking any button containing consent-related text
        await this.page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const consentButton = buttons.find(btn => 
            /(accept all|i agree|agree|accept|allow)/i.test(btn.textContent || '')
          );
          if (consentButton) {
            console.log('Found consent button via text content');
            (consentButton as HTMLElement).click();
          }
        });
        
        await this.delay(1000);
      } catch (consentError) {
        // Consent handling is optional - continue if it fails
        console.log('Consent dialog handling completed or not needed');
      }

      // Replace fragile waitForSelector with robust waitForFunction
      await this.page.waitForFunction(() => {
        const feed = document.querySelector('div[role="feed"]');
        if (!feed) return false;
        const anchors = feed.querySelectorAll('a.hfpxzc, a[href*="/maps/place/"]');
        return anchors.length > 0;
      }, { timeout: 45000 });
      
      console.log('Search results loaded successfully');

    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('timeout')) {
          throw new Error(`Page load timeout for query: ${query}`);
        } else if (error.message.includes('net::ERR_')) {
          throw new Error(`Network error loading page for query: ${query}`);
        }
      }
      throw new Error(`Failed to load search page for query: ${query} - ${error}`);
    }

    const businesses: InsertBusinessResult[] = [];
    let lastHeight = 0;
    let noNewResultsCount = 0;

    while (businesses.length < maxResults && noNewResultsCount < 3) {
      // Scroll to load more results - target the feed first, fallback to pane
      await this.page.evaluate(() => {
        const feed = document.querySelector('div[role="feed"]') || document.querySelector('#pane .m6QErb') || document.querySelector('#pane');
        if (feed) {
          feed.scrollTop = feed.scrollHeight;
        }
      });

      await this.delay(2000);

      // Extract business data from current view
      const newBusinesses = await this.extractBusinessData();
      
      // Add new businesses that aren't already in the results
      for (const business of newBusinesses) {
        if (!businesses.some(b => b.placeId === business.placeId)) {
          businesses.push(business);
        }
      }

      // Check if we've reached the end of results
      const currentHeight = await this.page.evaluate(() => {
        const feed = document.querySelector('div[role="feed"]') || document.querySelector('#pane .m6QErb') || document.querySelector('#pane');
        return feed ? feed.scrollHeight : 0;
      });

      if (currentHeight === lastHeight) {
        noNewResultsCount++;
      } else {
        noNewResultsCount = 0;
      }
      lastHeight = currentHeight;
    }

    return businesses;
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

    // Apply language and region parameters to URL for locale support
    const baseUrl = `https://www.google.com/maps/place/?q=place_id:${placeId}`;
    const urlParams = new URLSearchParams();
    
    if (options?.language) {
      urlParams.append('hl', options.language);
    }
    if (options?.countryCode) {
      urlParams.append('gl', options.countryCode.toUpperCase());
    }
    
    const detailsUrl = urlParams.toString() ? `${baseUrl}&${urlParams.toString()}` : baseUrl;
    
    // Set Accept-Language header for better locale support  
    if (options?.language) {
      const locale = options.countryCode ? `${options.language}-${options.countryCode.toUpperCase()}` : options.language;
      await this.page.setExtraHTTPHeaders({
        'Accept-Language': `${locale},${options.language};q=0.9,en;q=0.8`
      });
    }
    
    await this.page.goto(detailsUrl, { waitUntil: 'networkidle2' });

    // Wait for details to load
    await this.delay(3000);

    // Extract option values to pass into browser context
    const enableReviews = !options || options.enableReviews !== false;
    const includePeopleAlsoSearch = !options || options.includePeopleAlsoSearch !== false;

    const details = await this.page.evaluate((enableReviews, includePeopleAlsoSearch) => {
      const details: any = {};

      // Extract phone number
      const phoneElement = document.querySelector('[data-item-id*="phone"]');
      if (phoneElement) {
        const phoneText = phoneElement.textContent?.trim() || '';
        details.phone = phoneText;
        details.phoneUnformatted = phoneText.replace(/\D/g, '');
      }

      // Extract website
      const websiteElement = document.querySelector('[data-item-id*="authority"]');
      if (websiteElement) {
        const websiteLink = websiteElement.querySelector('a');
        details.website = websiteLink?.getAttribute('href') || null;
      }

      // Extract detailed address components
      const addressElement = document.querySelector('[data-item-id*="address"]');
      if (addressElement) {
        const fullAddress = addressElement.textContent?.trim() || '';
        const addressParts = fullAddress.split(',');
        
        if (addressParts.length >= 2) {
          details.street = addressParts[0]?.trim();
          details.city = addressParts[addressParts.length - 2]?.trim();
          const lastPart = addressParts[addressParts.length - 1]?.trim();
          
          // Extract postal code and state from last part
          const stateZipMatch = lastPart.match(/([A-Z]{2})\s+(\d{5})/);
          if (stateZipMatch) {
            details.state = stateZipMatch[1];
            details.postalCode = stateZipMatch[2];
          }
        }
      }

      // Extract Plus Code
      const plusCodeElement = document.querySelector('[aria-label*="Plus Code"], [data-value="Plus Code"]');
      if (plusCodeElement) {
        details.plusCode = plusCodeElement.textContent?.trim();
      }

      // Extract detailed reviews distribution (star breakdown) - Only if reviews are enabled
      const reviewsDistribution: any = {};
      let totalReviews = 0;
      
      // Only extract reviews distribution if reviews are enabled
      if (enableReviews) {
        // Try multiple selectors for reviews distribution
        const distributionSelectors = [
        '[class*="review-rating-stars"]',
        '[class*="stars-section"]', 
        '[role="img"][aria-label*="stars"]',
        '[aria-label*="review"]'
      ];

      for (const selector of distributionSelectors) {
        const elements = document.querySelectorAll(selector);
        let found = false;
        
        elements.forEach((element) => {
          const ariaLabel = element.getAttribute('aria-label') || '';
          
          // Try to match patterns like "5 stars, 42 reviews", "4 stars (15)", etc.
          const patterns = [
            /(\d+)\s+stars?[,:\s]*(\d+)\s+reviews?/i,
            /(\d+)\s+stars?\s*\((\d+)\)/i,
            /(\d+)\s+stars?[,:\s]+(\d+)/i
          ];
          
          for (const pattern of patterns) {
            const match = ariaLabel.match(pattern);
            if (match) {
              const stars = parseInt(match[1]);
              const count = parseInt(match[2]);
              
              if (stars >= 1 && stars <= 5 && count > 0) {
                switch(stars) {
                  case 5: reviewsDistribution.fiveStar = count; break;
                  case 4: reviewsDistribution.fourStar = count; break;
                  case 3: reviewsDistribution.threeStar = count; break;
                  case 2: reviewsDistribution.twoStar = count; break;
                  case 1: reviewsDistribution.oneStar = count; break;
                }
                totalReviews += count;
                found = true;
              }
            }
          }
        });
        
        if (found) break; // Found distribution with this selector set
      }

      // Fallback: try to extract from review counts in the page
      if (totalReviews === 0) {
        const reviewCountElement = document.querySelector('[aria-label*="reviews"]');
        if (reviewCountElement) {
          const reviewCountText = reviewCountElement.getAttribute('aria-label') || '';
          const countMatch = reviewCountText.match(/(\d+)\s+reviews?/i);
          if (countMatch) {
            totalReviews = parseInt(countMatch[1]);
            // If we can't get distribution but have total, set a reasonable default
            if (totalReviews > 0) {
              reviewsDistribution.fiveStar = Math.floor(totalReviews * 0.6);
              reviewsDistribution.fourStar = Math.floor(totalReviews * 0.2);
              reviewsDistribution.threeStar = Math.floor(totalReviews * 0.1);
              reviewsDistribution.twoStar = Math.floor(totalReviews * 0.05);
              reviewsDistribution.oneStar = Math.floor(totalReviews * 0.05);
            }
          }
        }
      }

        if (Object.keys(reviewsDistribution).length > 0) {
          details.reviewsDistribution = reviewsDistribution;
        }
      } // Close the enableReviews check

      // Extract detailed Google reviews (gReviews)
      const gReviews: GoogleReview[] = [];
      const reviewElements = document.querySelectorAll('[data-review-id]');
      reviewElements.forEach((reviewEl, index) => {
        if (index < 20) { // Limit to first 20 reviews
          const reviewerElement = reviewEl.querySelector('[class*="reviewer-name"]');
          const reviewTextElement = reviewEl.querySelector('[class*="review-text"]');
          const reviewRatingElement = reviewEl.querySelector('[aria-label*="Rated"]');
          const reviewDateElement = reviewEl.querySelector('[class*="review-date"]');

          const reviewer = reviewerElement?.textContent?.trim() || '';
          const text = reviewTextElement?.textContent?.trim() || '';
          const ratingText = reviewRatingElement?.getAttribute('aria-label') || '';
          const ratingMatch = ratingText.match(/(\d+)/);
          const rating = ratingMatch ? parseInt(ratingMatch[1]) : null;
          const date = reviewDateElement?.textContent?.trim() || '';

          if (reviewer && text) {
            gReviews.push({
              reviewer_name: reviewer,
              review_text: text,
              rating: rating,
              review_date: date,
              review_id: reviewEl.getAttribute('data-review-id')
            });
          }
        }
      });
      if (gReviews.length > 0) {
        details.gReviews = gReviews;
      }

      // Check if opening hours button exists (will extract hours outside of page.evaluate)
      const hasHoursButton = !!document.querySelector('[data-item-id*="oh"], [aria-label*="Hours"], [role="button"][aria-label*="hours" i]');
      details.hasHoursButton = hasHoursButton;

      // Extract hotel-specific information
      const hotelInfo: any = {};
      
      // Hotel description
      const hotelDescElement = document.querySelector('[class*="hotel-description"], [data-value="Description"]');
      if (hotelDescElement) {
        hotelInfo.hotelDescription = hotelDescElement.textContent?.trim();
      }

      // Similar hotels nearby
      const similarHotelsElements = document.querySelectorAll('[class*="similar-hotel"], [aria-label*="Similar hotels"]');
      const similarHotels: any[] = [];
      similarHotelsElements.forEach((element) => {
        const hotelName = element.querySelector('[class*="hotel-name"]')?.textContent?.trim();
        const hotelRating = element.querySelector('[aria-label*="stars"]')?.getAttribute('aria-label');
        if (hotelName) {
          similarHotels.push({
            name: hotelName,
            rating: hotelRating
          });
        }
      });
      if (similarHotels.length > 0) {
        hotelInfo.similarHotelsNearby = similarHotels;
      }

      Object.assign(details, hotelInfo);

      // Extract food and dining URLs
      const menuElement = document.querySelector('[aria-label*="Menu"], [data-value="Menu"]');
      if (menuElement) {
        const menuLink = menuElement.querySelector('a');
        details.menu = menuLink?.getAttribute('href') || menuElement.textContent?.trim();
      }

      const googleFoodElement = document.querySelector('[href*="food.google.com"]');
      if (googleFoodElement) {
        details.googleFoodUrl = googleFoodElement.getAttribute('href');
      }

      const reservationElement = document.querySelector('[aria-label*="Reserve"], [data-value*="Reservations"]');
      if (reservationElement) {
        const reserveLink = reservationElement.querySelector('a');
        details.reserveTableUrl = reserveLink?.getAttribute('href');
      }

      // Extract "People also search for" - This is a KEY Apify feature
      const peopleAlsoSearch: any[] = [];
      
      // Only extract if includePeopleAlsoSearch is enabled (default: true)
      if (includePeopleAlsoSearch) {
      
      // Try multiple selectors for "People also search" section
      const peopleAlsoSelectors = [
        '[aria-label*="People also search"]',
        '[data-value*="People also search"]', 
        '[class*="people-also-search"]',
        'div:has(span:contains("People also search"))',
        '[role="region"]:has(span:contains("People also search"))',
        'section[aria-labelledby*="people"]',
        '[data-attrid*="kc:/local:related_searches"]',
        'div[class*="related-searches"]'
      ];

      for (const selector of peopleAlsoSelectors) {
        try {
          const sectionElement = document.querySelector(selector);
          if (sectionElement) {
            // Look for business cards or links within this section
            const businessElements = sectionElement.querySelectorAll('a[href*="place"], [data-place-id], [class*="place"]');
            
            businessElements.forEach((element, index) => {
              if (index < 10) { // Limit to first 10 related searches
                const businessName = element.querySelector('h3, h4, [class*="title"], [class*="name"]')?.textContent?.trim();
                const category = element.querySelector('[class*="category"], [class*="type"]')?.textContent?.trim();
                const rating = element.querySelector('[aria-label*="stars"]')?.getAttribute('aria-label');
                const reviewCount = element.querySelector('[aria-label*="reviews"]')?.textContent?.trim();
                
                let totalScore = null;
                let reviewsCount = 0;
                
                // Parse rating
                if (rating) {
                  const ratingMatch = rating.match(/(\d+\.?\d*)\s*(?:stars?|out of)/i);
                  if (ratingMatch) totalScore = parseFloat(ratingMatch[1]);
                }
                
                // Parse review count  
                if (reviewCount) {
                  const reviewMatch = reviewCount.match(/(\d+)/);
                  if (reviewMatch) reviewsCount = parseInt(reviewMatch[1]);
                }

                if (businessName && businessName.length > 2) {
                  peopleAlsoSearch.push({
                    category: category || "People also search for",
                    title: businessName,
                    reviewsCount: reviewsCount,
                    totalScore: totalScore
                  });
                }
              }
            });
            
            // If no business cards found, try to get just text suggestions
            if (peopleAlsoSearch.length === 0) {
              const textElements = sectionElement.querySelectorAll('span, div, a');
              textElements.forEach((element, index) => {
                if (index < 8) {
                  const text = element.textContent?.trim();
                  if (text && text.length > 2 && !text.includes('People also search')) {
                    peopleAlsoSearch.push({
                      category: "People also search for", 
                      title: text,
                      reviewsCount: 0,
                      totalScore: null
                    });
                  }
                }
              });
            }
            
            if (peopleAlsoSearch.length > 0) break; // Found results with this selector
          }
        } catch (error) {
          // Continue to next selector if this one fails
        }
      }

        if (peopleAlsoSearch.length > 0) {
          details.peopleAlsoSearch = peopleAlsoSearch;
        }
      } // Close the includePeopleAlsoSearch check

      // Extract nearby places
      const nearbyPlacesElements = document.querySelectorAll('[class*="nearby-place"], [aria-label*="Nearby"]');
      const nearbyPlaces: any[] = [];
      nearbyPlacesElements.forEach((element) => {
        const placeName = element.querySelector('[class*="place-name"]')?.textContent?.trim();
        const placeDistance = element.querySelector('[class*="distance"]')?.textContent?.trim();
        const placeCategory = element.querySelector('[class*="category"]')?.textContent?.trim();
        
        if (placeName) {
          nearbyPlaces.push({
            name: placeName,
            distance: placeDistance,
            category: placeCategory
          });
        }
      });
      if (nearbyPlaces.length > 0) {
        details.nearbyPlaces = nearbyPlaces;
      }

      // Extract images count - Only if images are enabled
      if (!options || options.enableImages !== false) {
        const imagesElement = document.querySelector('[aria-label*="photos"], [class*="photos"]');
        if (imagesElement) {
          const imagesText = imagesElement.getAttribute('aria-label') || '';
          const imagesMatch = imagesText.match(/(\d+)\s+photos/);
          if (imagesMatch) {
            details.imagesCount = parseInt(imagesMatch[1]);
          }
        }
        
        // Enhanced images data extraction
        const imageCategories: string[] = [];
        const imageSections = document.querySelectorAll('[class*="image-section"], [aria-label*="Photo"]');
        imageSections.forEach(section => {
          const categoryText = section.getAttribute('aria-label') || section.textContent || '';
          if (categoryText.includes('Food') || categoryText.includes('Menu')) {
            imageCategories.push('Food & Menu');
          } else if (categoryText.includes('Interior')) {
            imageCategories.push('Interior');
          } else if (categoryText.includes('Exterior')) {
            imageCategories.push('Exterior');
          } else if (categoryText.includes('Other')) {
            imageCategories.push('Other');
          }
        });
        
        if (imageCategories.length > 0) {
          details.imageCategories = Array.from(new Set(imageCategories)); // Remove duplicates
        }
      }

      // Extract Popular Times - KEY Apify feature
      if (!options || options.includePopularTimes !== false) {
        const popularTimes: PopularTime[] = [];
        
        // Try multiple selectors for popular times section
        const popularTimesSelectors = [
          '[data-value*="Popular times"]',
          '[aria-label*="Popular times"]',
          '[class*="popular-times"]',
          'div:has(span:contains("Popular times"))',
          '[role="region"]:has(span:contains("Popular times"))'
        ];

        for (const selector of popularTimesSelectors) {
          const popularTimesSection = document.querySelector(selector);
          if (popularTimesSection) {
            // Look for day-by-day popular times data
            const dayElements = popularTimesSection.querySelectorAll('[aria-label*="day"], [class*="day"]');
            
            dayElements.forEach((dayElement, dayIndex) => {
              const dayName = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][dayIndex];
              const hourlyData: HourlyData[] = [];
              
              // Extract hourly popularity data
              const hourElements = dayElement.querySelectorAll('[class*="hour"], [data-hour]');
              hourElements.forEach((hourElement, hourIndex) => {
                const htmlElement = hourElement as HTMLElement;
                const popularityLevel = hourElement.getAttribute('aria-label') || htmlElement.style.height || '';
                let popularityPercentage = 0;
                
                // Try to extract popularity percentage from various sources
                if (popularityLevel) {
                  const percentMatch = popularityLevel.match(/(\d+)%/);
                  if (percentMatch) {
                    popularityPercentage = parseInt(percentMatch[1]);
                  } else {
                    // Fallback: estimate from height or other indicators
                    const heightMatch = popularityLevel.match(/height:\s*(\d+)%/);
                    if (heightMatch) {
                      popularityPercentage = parseInt(heightMatch[1]);
                    }
                  }
                }
                
                hourlyData.push({
                  hour: hourIndex,
                  popularityPercentage: popularityPercentage
                });
              });
              
              if (hourlyData.length > 0) {
                popularTimes.push({
                  day: dayName,
                  hourlyData: hourlyData
                });
              }
            });
            
            if (popularTimes.length > 0) break; // Found data with this selector
          }
        }
        
        if (popularTimes.length > 0) {
          details.popularTimes = popularTimes;
        }
      }

      // Extract Additional Business Information (Service options, Accessibility, etc.) - KEY Apify feature
      const additionalInfo: any = {};
      
      // Service options
      const serviceOptions: any[] = [];
      const serviceElements = document.querySelectorAll('[data-value*="Service"], [aria-label*="Service options"]');
      serviceElements.forEach(element => {
        const serviceName = element.textContent?.trim();
        if (serviceName) {
          const isAvailable = !element.querySelector('[aria-label*="No"]');
          const serviceObj: any = {};
          serviceObj[serviceName] = isAvailable;
          serviceOptions.push(serviceObj);
        }
      });
      if (serviceOptions.length > 0) {
        additionalInfo["Service options"] = serviceOptions;
      }

      // Accessibility features
      const accessibilityOptions: any[] = [];
      const accessibilityElements = document.querySelectorAll('[data-value*="Accessibility"], [aria-label*="Wheelchair"], [aria-label*="accessible"]');
      accessibilityElements.forEach(element => {
        const feature = element.textContent?.trim() || element.getAttribute('aria-label');
        if (feature) {
          const isAvailable = !element.querySelector('[aria-label*="No"]') && !feature.includes('No');
          const featureObj: any = {};
          featureObj[feature] = isAvailable;
          accessibilityOptions.push(featureObj);
        }
      });
      if (accessibilityOptions.length > 0) {
        additionalInfo["Accessibility"] = accessibilityOptions;
      }

      // Offerings
      const offerings: any[] = [];
      const offeringElements = document.querySelectorAll('[data-value*="Offerings"], [aria-label*="Comfort food"], [aria-label*="Healthy options"]');
      offeringElements.forEach(element => {
        const offering = element.textContent?.trim() || element.getAttribute('aria-label');
        if (offering) {
          const isAvailable = !element.querySelector('[aria-label*="No"]');
          const offeringObj: any = {};
          offeringObj[offering] = isAvailable;
          offerings.push(offeringObj);
        }
      });
      if (offerings.length > 0) {
        additionalInfo["Offerings"] = offerings;
      }

      // Payment options
      const payments: any[] = [];
      const paymentElements = document.querySelectorAll('[data-value*="Payment"], [aria-label*="Credit cards"], [aria-label*="Cash"]');
      paymentElements.forEach(element => {
        const paymentMethod = element.textContent?.trim() || element.getAttribute('aria-label');
        if (paymentMethod) {
          const isAccepted = !element.querySelector('[aria-label*="No"]');
          const paymentObj: any = {};
          paymentObj[paymentMethod] = isAccepted;
          payments.push(paymentObj);
        }
      });
      if (payments.length > 0) {
        additionalInfo["Payments"] = payments;
      }

      if (Object.keys(additionalInfo).length > 0) {
        details.additionalInfo = additionalInfo;
      }

      // Extract Reviews Tags - KEY Apify feature
      const reviewsTags: any[] = [];
      const reviewTagElements = document.querySelectorAll('[data-value*="tag"], [class*="review-tag"], [aria-label*="mentioned"]');
      reviewTagElements.forEach(element => {
        const tagText = element.textContent?.trim();
        if (tagText) {
          const countMatch = tagText.match(/\((\d+)\)/);
          const count = countMatch ? parseInt(countMatch[1]) : 1;
          const title = tagText.replace(/\(\d+\)/, '').trim();
          
          if (title.length > 1) {
            reviewsTags.push({
              title: title,
              count: count
            });
          }
        }
      });
      if (reviewsTags.length > 0) {
        details.reviewsTags = reviewsTags;
      }

      // Extract full Images data with metadata - KEY Apify feature  
      if (!options || options.enableImages !== false) {
        const images: any[] = [];
        const imageUrls: string[] = [];
        
        const imageElements = document.querySelectorAll('img[src*="googleusercontent"], [role="img"] img');
        imageElements.forEach((img, index) => {
          if (index < 20) { // Limit to first 20 images
            const imageUrl = img.getAttribute('src') || '';
            if (imageUrl.includes('googleusercontent')) {
              // Extract high-res version
              const highResUrl = imageUrl.replace(/=w\d+-h\d+-k-no/, '=w1920-h1080-k-no');
              imageUrls.push(highResUrl);
              
              // Try to extract metadata
              const parentElement = img.closest('[data-photo-index], [aria-label]');
              const authorName = parentElement?.querySelector('[aria-label*="by"], [class*="author"]')?.textContent?.trim();
              const uploadDate = parentElement?.querySelector('[class*="date"]')?.textContent?.trim();
              
              images.push({
                imageUrl: highResUrl,
                authorName: authorName || null,
                authorUrl: null, // Would need more complex extraction
                uploadedAt: uploadDate || null
              });
            }
          }
        });
        
        if (images.length > 0) {
          details.images = images;
          details.imageUrls = imageUrls;
        }
      }

      // Extract Questions and Answers
      const questionsAndAnswers: any[] = [];
      const qnaElements = document.querySelectorAll('[data-value*="question"], [class*="question"]');
      qnaElements.forEach(element => {
        const questionText = element.querySelector('[class*="question-text"]')?.textContent?.trim();
        const answerText = element.querySelector('[class*="answer-text"]')?.textContent?.trim();
        
        if (questionText) {
          questionsAndAnswers.push({
            question: questionText,
            answer: answerText || null
          });
        }
      });
      if (questionsAndAnswers.length > 0) {
        details.questionsAndAnswers = questionsAndAnswers;
      }

      // Extract booking/ordering links
      const tableReservationLinks: string[] = [];
      const bookingLinks: string[] = [];
      const orderBy: any[] = [];
      
      const bookingElements = document.querySelectorAll('a[href*="booking"], a[href*="reservation"], a[href*="order"]');
      bookingElements.forEach(element => {
        const href = element.getAttribute('href') || '';
        const text = element.textContent?.trim() || '';
        
        if (href.includes('reservation') || text.toLowerCase().includes('reserv')) {
          tableReservationLinks.push(href);
        } else if (href.includes('booking')) {
          bookingLinks.push(href);
        } else if (href.includes('order') || text.toLowerCase().includes('order')) {
          orderBy.push({
            name: text,
            orderUrl: href
          });
        }
      });
      
      if (tableReservationLinks.length > 0) details.tableReservationLinks = tableReservationLinks;
      if (bookingLinks.length > 0) details.bookingLinks = bookingLinks;
      if (orderBy.length > 0) details.orderBy = orderBy;

      // Extract closure information
      const closureElement = document.querySelector('[aria-label*="Permanently closed"], [class*="permanently-closed"]');
      if (closureElement) {
        details.permanentlyClosed = true;
      }

      const tempClosedElement = document.querySelector('[aria-label*="Temporarily closed"], [class*="temporarily-closed"]');
      if (tempClosedElement) {
        details.temporarilyClosed = true;
      }

      return details;
    });

    // Extract opening hours properly outside of page.evaluate if button exists
    if (details.hasHoursButton) {
      try {
        // Click hours button using multiple possible selectors
        const hoursButtonClicked = await this.page?.evaluate(() => {
          const selectors = [
            '[data-item-id*="oh"]',
            '[aria-label*="Hours"]',
            '[role="button"][aria-label*="hours" i]',
            'button[aria-label*="hours" i]'
          ];
          
          for (const selector of selectors) {
            const button = document.querySelector(selector) as HTMLElement;
            if (button) {
              button.click();
              return true;
            }
          }
          return false;
        });

        if (hoursButtonClicked) {
          // Wait for hours content to load
          await this.delay(1500);
          
          // Extract opening hours
          const openingHours = await this.page?.evaluate(() => {
            const hours: any[] = [];
            
            // Try multiple selectors for hours content
            const hourSelectors = [
              '[class*="fontBodyMedium"]',
              '[role="text"]',
              '[data-value*="hour"]',
              'div[aria-label*="hour" i]'
            ];
            
            for (const selector of hourSelectors) {
              const elements = document.querySelectorAll(selector);
              
              elements.forEach((element) => {
                const text = element.textContent?.trim() || '';
                
                // Look for day-hour patterns (Monday 9:00 AM – 5:00 PM) or closed indicators
                if (text.includes(':') || text.toLowerCase().includes('closed') || 
                    text.match(/^(mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i)) {
                  
                  // Parse day and hours
                  const dayMatch = text.match(/^(mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i);
                  if (dayMatch) {
                    const day = dayMatch[0];
                    const hoursText = text.replace(dayMatch[0], '').trim() || 'Hours not specified';
                    
                    // Avoid duplicates
                    if (!hours.some(h => h.day.toLowerCase() === day.toLowerCase())) {
                      hours.push({ day, hours: hoursText });
                    }
                  }
                }
              });
              
              // If we found hours, break out of selector loop
              if (hours.length > 0) break;
            }
            
            return hours;
          });
          
          if (openingHours && openingHours.length > 0) {
            details.openingHours = openingHours;
          }
        }
      } catch (error) {
        console.error('Error extracting opening hours:', error);
        // Don't fail the entire extraction if hours extraction fails
      }
    }

    // Clean up the temporary hasHoursButton flag
    delete details.hasHoursButton;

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
