import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle,
  DialogDescription 
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import type { ExportFormat } from "@shared/schema";

interface ExportDialogProps {
  jobId: string;
  isOpen: boolean;
  onClose: () => void;
}

const exportFormats: Array<{ value: ExportFormat; label: string; icon: React.ReactNode; description: string }> = [
  {
    value: "json",
    label: "JSON",
    icon: <FileJson className="h-4 w-4" />,
    description: "Complete data with nested structures"
  },
  {
    value: "csv",
    label: "CSV",
    icon: <FileSpreadsheet className="h-4 w-4" />,
    description: "Spreadsheet-friendly format"
  },
  {
    value: "excel",
    label: "Excel",
    icon: <FileSpreadsheet className="h-4 w-4" />,
    description: "Microsoft Excel format (.xlsx)"
  },
];

const exportViews = [
  { id: "basic", label: "Basic Info", description: "Name, address, contact, rating" },
  { id: "detailed", label: "Detailed Info", description: "All available business data" },
  { id: "contact", label: "Contact Enrichment", description: "Social media and contact details" },
  { id: "leads", label: "Business Leads", description: "LinkedIn profiles and lead data" },
];

export default function ExportDialog({ jobId, isOpen, onClose }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>("json");
  const [selectedViews, setSelectedViews] = useState<string[]>(["basic"]);
  const { toast } = useToast();

  const exportMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/jobs/${jobId}/export?format=${format}`, {
        method: "GET",
        credentials: "include",
      });
      
      if (!response.ok) {
        throw new Error("Export failed");
      }
      
      return response.blob();
    },
    onSuccess: (blob) => {
      // Create download link
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      
      const extension = format === "json" ? "json" : format === "excel" ? "xlsx" : "csv";
      link.download = `results_${jobId}.${extension}`;
      
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      toast({
        title: "Export successful",
        description: `Data exported as ${format.toUpperCase()} file.`,
      });
      
      onClose();
    },
    onError: (error) => {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Unknown error occurred",
        variant: "destructive",
      });
    },
  });

  const handleViewToggle = (viewId: string, checked: boolean) => {
    if (checked) {
      setSelectedViews(prev => [...prev, viewId]);
    } else {
      setSelectedViews(prev => prev.filter(id => id !== viewId));
    }
  };

  const handleExport = () => {
    if (selectedViews.length === 0) {
      toast({
        title: "No views selected",
        description: "Please select at least one view to export.",
        variant: "destructive",
      });
      return;
    }
    
    exportMutation.mutate();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md" data-testid="dialog-export">
        <DialogHeader>
          <DialogTitle data-testid="text-export-title">Export Data</DialogTitle>
          <DialogDescription>
            Choose the format and data views you want to export.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-6">
          {/* Format Selection */}
          <div>
            <Label className="text-sm font-medium mb-3 block">Export Format</Label>
            <RadioGroup value={format} onValueChange={(value) => setFormat(value as ExportFormat)}>
              {exportFormats.map((fmt) => (
                <div key={fmt.value} className="flex items-center space-x-3">
                  <RadioGroupItem 
                    value={fmt.value} 
                    id={fmt.value}
                    data-testid={`radio-format-${fmt.value}`}
                  />
                  <Label htmlFor={fmt.value} className="flex items-center space-x-2 cursor-pointer">
                    {fmt.icon}
                    <div>
                      <div className="font-medium">{fmt.label}</div>
                      <div className="text-xs text-muted-foreground">{fmt.description}</div>
                    </div>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          {/* View Selection */}
          <div>
            <Label className="text-sm font-medium mb-3 block">Data Views</Label>
            <div className="space-y-3">
              {exportViews.map((view) => (
                <div key={view.id} className="flex items-start space-x-3">
                  <Checkbox
                    id={view.id}
                    checked={selectedViews.includes(view.id)}
                    onCheckedChange={(checked) => handleViewToggle(view.id, !!checked)}
                    data-testid={`checkbox-view-${view.id}`}
                  />
                  <Label htmlFor={view.id} className="cursor-pointer">
                    <div className="font-medium">{view.label}</div>
                    <div className="text-xs text-muted-foreground">{view.description}</div>
                  </Label>
                </div>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex justify-end space-x-2 pt-4 border-t">
            <Button 
              variant="outline" 
              onClick={onClose}
              data-testid="button-cancel-export"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleExport}
              disabled={exportMutation.isPending || selectedViews.length === 0}
              data-testid="button-confirm-export"
            >
              <Download className="h-4 w-4 mr-2" />
              {exportMutation.isPending ? "Exporting..." : "Export"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
