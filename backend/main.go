package main

import (
	"log"
	"os"
	"time"

	"project-chimera/backend/controllers"
	"project-chimera/backend/models"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/joho/godotenv"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var DB *gorm.DB

func initDB() {
	dsn := "host=" + os.Getenv("DB_HOST") + 
		" user=" + os.Getenv("DB_USER") + 
		" password=" + os.Getenv("DB_PASSWORD") + 
		" dbname=" + os.Getenv("DB_NAME") + 
		" port=5432 sslmode=disable TimeZone=UTC"
	
	var err error
	// Retry logic for DB connection
	for i := 0; i < 5; i++ {
		DB, err = gorm.Open(postgres.Open(dsn), &gorm.Config{})
		if err == nil {
			log.Println("Database connected successfully")
			break
		}
		log.Printf("Failed to connect to database (attempt %d/5). Retrying in 2s...\n", i+1)
		time.Sleep(2 * time.Second)
	}

	if err != nil {
		log.Println("Could not connect to database after retries.")
	}
}

func main() {
	// Load .env file if present
	if err := godotenv.Load(); err != nil {
		log.Println("No .env file found, relying on environment variables")
	}

	app := fiber.New()

	// Middleware
	app.Use(logger.New())
	app.Use(cors.New())

	// Database
	initDB()

	if DB != nil {
		log.Println("Running migrations...")
		DB.AutoMigrate(&models.User{}, &models.Provider{}, &models.File{})
		log.Println("Seeding data...")
		controllers.SeedData(DB)
	}

	// Routes
	app.Get("/", func(c *fiber.Ctx) error {
		return c.SendString("Project Chimera Backend is Runnnig!")
	})
    
    app.Get("/health", func(c *fiber.Ctx) error {
        if DB == nil {
            return c.Status(503).JSON(fiber.Map{"status": "database unavailable"})
        }
        return c.JSON(fiber.Map{"status": "ok"})
    })

    // API Routes
    api := app.Group("/api")
    api.Get("/dashboard", controllers.GetDashboard(DB))
    api.Get("/files", controllers.GetFiles(DB))
    api.Post("/upload", controllers.UploadFile(DB))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Fatal(app.Listen(":" + port))
}
