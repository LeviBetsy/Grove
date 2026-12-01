pkill -f "PORT=4399"
lsof -ti tcp:4399 | xargs kill 2>/dev/null
echo stopped