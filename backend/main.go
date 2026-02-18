package main

import (
	"log"
	"os"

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
	DB, err = gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Println("Failed to connect to database. Retrying/Waiting...")
        // In production, implement retry logic
	} else {
        log.Println("Database connected successfully")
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

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Fatal(app.Listen(":" + port))
}
