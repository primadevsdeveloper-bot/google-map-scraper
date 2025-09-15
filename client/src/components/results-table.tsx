import { useState } from "react";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Eye, ExternalLink, Star, StarHalf, ChevronLeft, ChevronRight } from "lucide-react";
import type { BusinessResult } from "@shared/schema";

interface ResultsTableProps {
  results: BusinessResult[];
  isLoading: boolean;
}

const ITEMS_PER_PAGE = 25;

export default function ResultsTable({ results, isLoading }: ResultsTableProps) {
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.ceil(results.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const currentResults = results.slice(startIndex, endIndex);

  const renderStars = (rating: number) => {
    const stars = [];
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating % 1 !== 0;

    for (let i = 0; i < fullStars; i++) {
      stars.push(<Star key={i} className="h-3 w-3 fill-yellow-400 text-yellow-400" />);
    }

    if (hasHalfStar) {
      stars.push(<StarHalf key="half" className="h-3 w-3 fill-yellow-400 text-yellow-400" />);
    }

    const emptyStars = 5 - Math.ceil(rating);
    for (let i = 0; i < emptyStars; i++) {
      stars.push(<Star key={`empty-${i}`} className="h-3 w-3 text-muted-foreground" />);
    }

    return stars;
  };

  const getCategoryColor = (category: string) => {
    const colors = {
      'Restaurant': 'bg-green-100 text-green-800',
      'Cafe': 'bg-blue-100 text-blue-800',
      'Coffee shop': 'bg-blue-100 text-blue-800',
      'Bar': 'bg-purple-100 text-purple-800',
      'Hotel': 'bg-orange-100 text-orange-800',
    };
    return colors[category as keyof typeof colors] || 'bg-gray-100 text-gray-800';
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-0">
          <div className="space-y-4 p-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex items-center space-x-4">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (results.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-muted-foreground" data-testid="text-no-results">
            No results found. Start a scraping job to see businesses here.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-80">
                  <div className="flex items-center space-x-1">
                    <span>Business Name</span>
                  </div>
                </TableHead>
                <TableHead className="w-60">Address</TableHead>
                <TableHead className="w-32">
                  <div className="flex items-center space-x-1">
                    <span>Rating</span>
                  </div>
                </TableHead>
                <TableHead className="w-48">Contact</TableHead>
                <TableHead className="w-32">Category</TableHead>
                <TableHead className="w-24">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {currentResults.map((business, index) => (
                <TableRow 
                  key={business.id} 
                  className="hover:bg-muted/30 transition-colors"
                  data-testid={`row-business-${index}`}
                >
                  <TableCell>
                    <div>
                      <div className="font-medium text-foreground" data-testid={`text-business-name-${index}`}>
                        {business.title}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {business.temporarilyClosed ? "Temporarily closed" :
                         business.permanentlyClosed ? "Permanently closed" :
                         "Status unknown"}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    <div data-testid={`text-business-address-${index}`}>
                      {business.street && <div>{business.street}</div>}
                      {business.city && business.state && (
                        <div>{business.city}, {business.state} {business.postalCode}</div>
                      )}
                      {!business.street && business.address && (
                        <div>{business.address}</div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {business.totalScore && (
                      <div className="flex items-center space-x-1">
                        <span className="font-medium" data-testid={`text-business-rating-${index}`}>
                          {business.totalScore}
                        </span>
                        <div className="flex">
                          {renderStars(Number(business.totalScore))}
                        </div>
                        <span className="text-sm text-muted-foreground">
                          ({business.reviewsCount || 0})
                        </span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    <div data-testid={`text-business-contact-${index}`}>
                      {business.phone && <div>{business.phone}</div>}
                      {business.website && (
                        <div className="text-muted-foreground truncate max-w-32">
                          {new URL(business.website).hostname}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {business.categoryName && (
                      <Badge 
                        variant="secondary" 
                        className={getCategoryColor(business.categoryName)}
                        data-testid={`badge-business-category-${index}`}
                      >
                        {business.categoryName}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex space-x-2">
                      <Button 
                        variant="ghost" 
                        size="sm"
                        data-testid={`button-view-business-${index}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      {business.website && (
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          data-testid={`button-visit-website-${index}`}
                        >
                          <a href={business.website} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-border bg-muted/30">
            <div className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground" data-testid="text-pagination-info">
                Showing {startIndex + 1}-{Math.min(endIndex, results.length)} of {results.length} results
              </div>
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(currentPage - 1)}
                  data-testid="button-previous-page"
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Previous
                </Button>
                
                <div className="flex items-center space-x-1">
                  {/* Show page numbers */}
                  {[...Array(Math.min(5, totalPages))].map((_, i) => {
                    const pageNum = i + 1;
                    const isActive = pageNum === currentPage;
                    
                    return (
                      <Button
                        key={pageNum}
                        variant={isActive ? "default" : "outline"}
                        size="sm"
                        onClick={() => setCurrentPage(pageNum)}
                        data-testid={`button-page-${pageNum}`}
                      >
                        {pageNum}
                      </Button>
                    );
                  })}
                  
                  {totalPages > 5 && (
                    <>
                      <span className="text-sm text-muted-foreground">...</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCurrentPage(totalPages)}
                        data-testid={`button-page-${totalPages}`}
                      >
                        {totalPages}
                      </Button>
                    </>
                  )}
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(currentPage + 1)}
                  data-testid="button-next-page"
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
