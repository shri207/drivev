package controllers

import (
	"fmt"
	"math/rand"
	"os"
	"project-chimera/backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

// DashboardStats holds aggregated data for the dashboard
type DashboardStats struct {
	TotalSpace    int64         `json:"totalSpace"`
	UsedSpace     int64         `json:"usedSpace"`
	ProviderCount int64         `json:"providerCount"`
	Providers     []string      `json:"providers"`
	RecentFiles   []models.File `json:"recentFiles"`
}

// SeedData populates the database with initial data
func SeedData(db *gorm.DB) {
	var count int64
	db.Model(&models.User{}).Count(&count)
	if count == 0 {
		user := models.User{
			Email:    "demo@chimera.com",
			Password: "hashed_password_placeholder",
		}
		db.Create(&user)

		providers := []models.Provider{
			{UserID: user.ID, Name: "Google Drive", TotalSpace: 15 * 1024 * 1024 * 1024, UsedSpace: 5 * 1024 * 1024 * 1024},
			{UserID: user.ID, Name: "Dropbox", TotalSpace: 2 * 1024 * 1024 * 1024, UsedSpace: 500 * 1024 * 1024},
			{UserID: user.ID, Name: "OneDrive", TotalSpace: 5 * 1024 * 1024 * 1024, UsedSpace: 1 * 1024 * 1024 * 1024},
		}
		db.Create(&providers)

		files := []models.File{
			{UserID: user.ID, Name: "Project_Proposal.pdf", Size: 2 * 1024 * 1024, MimeType: "application/pdf", Status: "synced"},
			{UserID: user.ID, Name: "Vacation_Photos.zip", Size: 150 * 1024 * 1024, MimeType: "application/zip", Status: "synced"},
			{UserID: user.ID, Name: "Budget_2024.xlsx", Size: 25 * 1024, MimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", Status: "synced"},
		}
		db.Create(&files)

		fmt.Println("Database seeded with demo data")
	}
}

// GetDashboard returns stats for the dashboard
func GetDashboard(db *gorm.DB) fiber.Handler {
	return func(c *fiber.Ctx) error {
		var providers []models.Provider
		var files []models.File

		// In a real app, we'd get the UserID from the JWT context
		userID := 1

		db.Where("user_id = ?", userID).Find(&providers)
		db.Where("user_id = ?", userID).Order("created_at desc").Limit(5).Find(&files)

		var totalSpace, usedSpace int64
		var providerNames []string

		for _, p := range providers {
			totalSpace += p.TotalSpace
			usedSpace += p.UsedSpace
			providerNames = append(providerNames, p.Name)
		}

		stats := DashboardStats{
			TotalSpace:    totalSpace,
			UsedSpace:     usedSpace,
			ProviderCount: int64(len(providers)),
			Providers:     providerNames,
			RecentFiles:   files,
		}

		return c.JSON(stats)
	}
}

// GetFiles returns all files for a user
func GetFiles(db *gorm.DB) fiber.Handler {
	return func(c *fiber.Ctx) error {
		var files []models.File
		userID := 1 // Mock user ID
		db.Where("user_id = ?", userID).Order("created_at desc").Find(&files)
		return c.JSON(files)
	}
}

// UploadFile handles file upload
func UploadFile(db *gorm.DB) fiber.Handler {
	return func(c *fiber.Ctx) error {
		file, err := c.FormFile("file")
		if err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "File upload failed"})
		}

		// Ensure uploads directory exists
		os.MkdirAll("./uploads", 0755)

		// Save file to disk
		filename := fmt.Sprintf("./uploads/%d_%s", time.Now().Unix(), file.Filename)
		if err := c.SaveFile(file, filename); err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Failed to save file"})
		}

		// Create DB entry
		newFile := models.File{
			UserID:    1, // Mock user ID
			Name:      file.Filename,
			Size:      file.Size,
			MimeType:  file.Header.Get("Content-Type"),
			Status:    "synced", // Mock status
			CreatedAt: time.Now(),
		}

		// Simulate random "syncing" status for effect
		if rand.Intn(2) == 0 {
			newFile.Status = "syncing"
		}

		db.Create(&newFile)

		return c.JSON(newFile)
	}
}
