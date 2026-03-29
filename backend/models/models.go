package models

import (
	"time"

)

type User struct {
	ID        uint           `gorm:"primaryKey"`
	Email     string         `gorm:"unique;not null"`
	Password  string         `gorm:"not null"`
	CreatedAt time.Time
	UpdatedAt time.Time
}

type Provider struct {
	ID         uint           `gorm:"primaryKey"`
	UserID     uint           `gorm:"not null"`
	Name       string         `gorm:"not null"`
	TotalSpace int64          `gorm:"default:0"`
	UsedSpace  int64          `gorm:"default:0"`
	IsActive   bool           `gorm:"default:true"`
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

type File struct {
	ID         uint           `gorm:"primaryKey"`
	UserID     uint           `gorm:"not null"`
	Name       string         `gorm:"not null"`
	Size       int64          `gorm:"not null"`
	MimeType   string         `gorm:"not null"`
	Status     string         `gorm:"default:'synced'"` // synced, syncing, error
	CreatedAt  time.Time
	UpdatedAt  time.Time
}
