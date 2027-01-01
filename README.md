# Aser console backend

Aser is the admin backend for a company that sells customer tracking software to organizations such as hospitals.

## The problem

Many organizations keep customer records in scattered, unorganized places. Records get lost, staff waste time searching for them, and service is delayed. In a hospital, that means patients wait longer.

The customer tracking system gives each organization one place for its records. This repository is the part used by the company that sells it: it manages which organizations are clients, what they have agreed to pay, and whether their access is active.

## Features

- Register client organizations and their first administrator
- Create contracts and record payments, with receipt uploads
- Reverse a wrong payment while keeping the original record
- Suspend clients automatically when a payment is overdue, and restore access when they pay
- View clients and payments on a dashboard

## Built with

Node.js, Express, MongoDB (# Aser console backend

Aser is the admin backend for a company that sells customer tracking software to organizations such as hospitals.

## The problem

Many organizations keep customer records in scattered, unorganized places. Records get lost, staff waste time searching for them, and service is delayed. In a hospital, that means patients wait longer.

The customer tracking system gives each organization one place for its records. This repository is the part used by the company that sells it: it manages which organizations are clients, what they have agreed to pay, and whether their access is active.

## Features

- Register client organizations and their first administrator
- Create contracts and record payments, with receipt uploads
- Reverse a wrong payment while keeping the original record
- Suspend clients automatically when a payment is overdue, and restore access when they pay
- View clients and payments on a dashboard

## Built with

Node.js, Express, MongoDB (Mongoose), Zod for validation, and JWT for sign-in.

## Run it

You need Node.js 20 or later. This starts the API with a temporary in-memory database.


The tests call the API against an in-memory database.

## Code layout

| Folder | Contents |

 `src/routes`, `src/controllers`, HTTP endpoints 
 `src/services`, Business logic 
`src/models`, Database schemas 
`src/middleware` , Sign-in checks, validation and error handling 
`src/jobs` , Hourly check for overdue clients 
`test`,  API tests 

## Eyerusalem's Contribution

Database models (`src/models`), middleware (`src/middleware`), the scheduled job that checks for overdue clients (`src/jobs`), and shared utilities (`src/utils`) 
Mongoose), Zod for validation, and JWT for sign-in.

## Run it

You need Node.js 20 or later. This starts the API with a temporary in-memory database.


The tests call the API against an in-memory database.

## Code layout

| Folder | Contents |

 `src/routes`, `src/controllers`, HTTP endpoints 
 `src/services`, Business logic 
`src/models`, Database schemas 
`src/middleware` , Sign-in checks, validation and error handling 
`src/jobs` , Hourly check for overdue clients 
`test`,  API tests 

## Eyerusalem's Contribution

Database models (`src/models`), middleware (`src/middleware`), the scheduled job that checks for overdue clients (`src/jobs`), and shared utilities (`src/utils`) 
