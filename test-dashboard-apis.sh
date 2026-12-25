#!/bin/bash

# Test script for dashboard APIs
# Usage: TOKEN=<access token> ./test-dashboard-apis.sh
# Get a token from POST /api/auth/login on your local server.
TOKEN="${TOKEN:?Set TOKEN to an access token from POST /api/auth/login}"

echo "Testing Dashboard APIs..."
echo "========================"

echo -e "\n1. Testing /api/dashboard/stats"
curl -s -X GET http://localhost:3000/api/dashboard/stats \
  -H "Authorization: Bearer $TOKEN" | jq '.'

echo -e "\n2. Testing /api/dashboard/activity"
curl -s -X GET http://localhost:3000/api/dashboard/activity \
  -H "Authorization: Bearer $TOKEN" | jq '.'

echo -e "\n3. Testing /api/dashboard/analytics"
curl -s -X GET http://localhost:3000/api/dashboard/analytics \
  -H "Authorization: Bearer $TOKEN" | jq '.'

echo -e "\n4. Testing /api/dashboard/sessions"
curl -s -X GET http://localhost:3000/api/dashboard/sessions \
  -H "Authorization: Bearer $TOKEN" | jq '.'

echo -e "\n5. Testing /api/dashboard/suggestions"
curl -s -X GET http://localhost:3000/api/dashboard/suggestions \
  -H "Authorization: Bearer $TOKEN" | jq '.'

echo -e "\n6. Testing /api/dashboard/achievements/recent"
curl -s -X GET http://localhost:3000/api/dashboard/achievements/recent \
  -H "Authorization: Bearer $TOKEN" | jq '.'

echo -e "\nAll tests completed!"
