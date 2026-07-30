"""
Flask Integration Module for Next.js Frontend
Dashboard application entry point
"""
import os
from datetime import datetime, timedelta
from flask import Flask, send_from_directory, request, jsonify
from flask_cors import CORS
from frontend_integration import setup_nextjs_frontend
from api_client import AvanteAPIClient

# Create Flask app
app = Flask(__name__)

# Enable CORS
CORS(app)

# Setup frontend serving
setup_nextjs_frontend(app)

def _setup_nextjs_frontend(app):
    """
    Setup Next.js frontend serving with Flask
    
    Usage in app.py:
        from frontend_integration import setup_nextjs_frontend
        setup_nextjs_frontend(app)
    """
    
    # Enable CORS for all routes
    CORS(app, resources={
        r"/api/*": {
            "origins": ["http://localhost:3000", "http://localhost:5000"],
            "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
            "allow_headers": ["Content-Type", "Authorization"]
        }
    })
    
    # Path to Next.js build output
    frontend_build_path = os.path.join(
        os.path.dirname(__file__), 
        'frontend-nextjs/out'
    )
    
    @app.route('/', defaults={'path': ''})
    @app.route('/<path:path>')
    def serve_nextjs_frontend(path):
        """
        Serve Next.js frontend files
        Falls back to index.html for client-side routing
        """
        # Check if path is a static file
        if path != '' and os.path.exists(os.path.join(frontend_build_path, path)):
            return send_from_directory(frontend_build_path, path)
        
        # Check if file exists without path
        full_path = os.path.join(frontend_build_path, path)
        if os.path.exists(full_path) and os.path.isfile(full_path):
            return send_from_directory(frontend_build_path, path)
        
        # Fallback to index.html for SPA routing
        if os.path.exists(os.path.join(frontend_build_path, 'index.html')):
            return send_from_directory(frontend_build_path, 'index.html')
        
        return {'error': 'Frontend not built. Run: npm run build'}, 404


def setup_api_endpoints(app):
    """
    Setup API endpoints that fetch data from real Avante/IOSPL APIs
    """
    
    @app.route('/api/avante/sales', methods=['GET'])
    def get_avante_sales():
        """Get Avante sales data"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            # Fetch from real API
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
            
            # Extract data from response (API returns "report_data" field)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            return jsonify({
                'status': 'success',
                'data': sales_data,
                'count': len(sales_data)
            })
        except Exception as e:
            return jsonify({
                'status': 'error',
                'message': str(e),
                'data': []
            }), 500
    
    @app.route('/api/avante/stats', methods=['GET'])
    def get_avante_stats():
        """Get Avante dashboard statistics"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            # Fetch from real API
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            # Parse and calculate statistics
            stats = AvanteAPIClient.parse_sales_data(sales_data)
            
            return jsonify(stats)
        except Exception as e:
            return jsonify({
                'total_revenue': 0,
                'total_quantity': 0,
                'total_dealers': 0,
                'total_products': 0,
                'error': str(e)
            }), 500
    
    @app.route('/api/avante/dealer-performance', methods=['GET'])
    def get_avante_dealer_performance():
        """Get Avante dealer performance data"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        print(f"🔍 API Call: dealer-performance, start_date={start_date}, end_date={end_date}")
        
        try:
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            dealer_performance = AvanteAPIClient.get_dealer_performance(sales_data)
            print(f"✅ Returning {len(dealer_performance)} dealer records")
            return jsonify(dealer_performance)
        except Exception as e:
            print(f"❌ Error in dealer-performance: {str(e)}")
            return jsonify([]), 500
    
    @app.route('/api/avante/state-performance', methods=['GET'])
    def get_avante_state_performance():
        """Get Avante state-wise performance"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            state_performance = AvanteAPIClient.get_state_performance(sales_data)
            return jsonify(state_performance)
        except Exception as e:
            return jsonify([]), 500
    
    @app.route('/api/avante/category-performance', methods=['GET'])
    def get_avante_category_performance():
        """Get Avante category-wise performance"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            category_performance = AvanteAPIClient.get_category_performance(sales_data)
            return jsonify(category_performance)
        except Exception as e:
            return jsonify([]), 500
    
    @app.route('/api/avante/city-performance', methods=['GET'])
    def get_avante_city_performance():
        """Get Avante city-wise performance"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            city_performance = AvanteAPIClient.get_city_performance(sales_data)
            return jsonify(city_performance)
        except Exception as e:
            return jsonify([]), 500
    
    # IOSPL endpoints
    @app.route('/api/iospl/sales', methods=['GET'])
    def get_iospl_sales():
        """Get IOSPL sales data"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            # Fetch from real API
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
            
            # Extract data from response (API returns "report_data" field)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            return jsonify({
                'status': 'success',
                'data': sales_data,
                'count': len(sales_data)
            })
        except Exception as e:
            return jsonify({
                'status': 'error',
                'message': str(e),
                'data': []
            }), 500
    
    @app.route('/api/iospl/stats', methods=['GET'])
    def get_iospl_stats():
        """Get IOSPL statistics"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            # Fetch from real API
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            # Parse and calculate statistics
            stats = AvanteAPIClient.parse_sales_data(sales_data)
            
            return jsonify(stats)
        except Exception as e:
            return jsonify({
                'total_revenue': 0,
                'total_quantity': 0,
                'total_dealers': 0,
                'total_products': 0,
                'error': str(e)
            }), 500
    
    @app.route('/api/iospl/dealer-performance', methods=['GET'])
    def get_iospl_dealer_performance():
        """Get IOSPL dealer performance data"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            dealer_performance = AvanteAPIClient.get_dealer_performance(sales_data)
            return jsonify(dealer_performance)
        except Exception as e:
            return jsonify([]), 500
    
    @app.route('/api/iospl/state-performance', methods=['GET'])
    def get_iospl_state_performance():
        """Get IOSPL state-wise performance"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            state_performance = AvanteAPIClient.get_state_performance(sales_data)
            return jsonify(state_performance)
        except Exception as e:
            return jsonify([]), 500
    
    @app.route('/api/iospl/category-performance', methods=['GET'])
    def get_iospl_category_performance():
        """Get IOSPL category-wise performance"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            category_performance = AvanteAPIClient.get_category_performance(sales_data)
            return jsonify(category_performance)
        except Exception as e:
            return jsonify([]), 500
    
    @app.route('/api/iospl/city-performance', methods=['GET'])
    def get_iospl_city_performance():
        """Get IOSPL city-wise performance"""
        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')
        
        try:
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
            sales_data = api_response.get('report_data', []) if isinstance(api_response.get('report_data'), list) else []
            
            city_performance = AvanteAPIClient.get_city_performance(sales_data)
            return jsonify(city_performance)
        except Exception as e:
            return jsonify([]), 500
    
    def _fetch_sales(mode, start_date, end_date):
        """Fetch raw sales rows for either dashboard mode"""
        if mode == 'avante':
            api_response = AvanteAPIClient.get_avante_sales(start_date, end_date)
        else:
            api_response = AvanteAPIClient.get_iospl_sales(start_date, end_date)
        report_data = api_response.get('report_data')
        return report_data if isinstance(report_data, list) else []

    # How many months back to look when hunting for a dealer's last invoice
    LAST_BILLING_LOOKBACK_MONTHS = 18

    def _month_bounds(anchor, months_back):
        """First and last day of the month `months_back` months before `anchor`"""
        month_index = anchor.year * 12 + (anchor.month - 1) - months_back
        year, month = divmod(month_index, 12)
        first = datetime(year, month + 1, 1)
        if month == 11:
            last = datetime(year + 1, 1, 1) - timedelta(days=1)
        else:
            last = datetime(year, month + 2, 1) - timedelta(days=1)
        return first, last

    def _last_billing_months(mode, anchor, dealer_names):
        """
        Find each dealer's most recent billing month.

        Upstream rows carry no transaction date, so the only way to place a sale
        in time is to ask for a narrow window. We walk backwards one month at a
        time and stop early once every dealer is accounted for. Resolution is
        therefore a month, not a day -- the returned date is the last day of the
        month in which the dealer last billed.
        """
        pending = set(dealer_names)
        found = {}

        for months_back in range(LAST_BILLING_LOOKBACK_MONTHS):
            if not pending:
                break

            month_start, month_end = _month_bounds(anchor, months_back)
            if month_start > anchor:
                continue

            try:
                rows = _fetch_sales(
                    mode,
                    month_start.strftime('%d-%m-%Y'),
                    min(month_end, anchor).strftime('%d-%m-%Y'),
                )
            except Exception:
                # A single bad month shouldn't sink the whole table
                continue

            for row in rows:
                name = row.get('comp_nm')
                if name not in pending:
                    continue
                try:
                    if float(row.get('SV') or 0) <= 0:
                        continue
                except (TypeError, ValueError):
                    continue
                found[name] = min(month_end, anchor)
                pending.discard(name)

        return found

    @app.route('/api/<mode>/comparative-analysis', methods=['GET'])
    def get_comparative_analysis(mode):
        """
        Get sales rows for the comparative analysis table, tagged by year.

        The upstream rows carry no date, so a single call over a multi-year range
        comes back with no way to tell the years apart. Instead we query each year
        separately (clamped to the requested range) and stamp a 'year' field on
        every row. The frontend groups on that.
        """
        if mode not in ('avante', 'iospl'):
            return jsonify({'status': 'error', 'message': 'Unknown mode', 'report_data': []}), 404

        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')

        try:
            start = datetime.strptime(start_date, '%d-%m-%Y')
            end = datetime.strptime(end_date, '%d-%m-%Y')
        except ValueError:
            return jsonify({
                'status': 'error',
                'message': 'Dates must be DD-MM-YYYY',
                'report_data': []
            }), 400

        if end < start:
            start, end = end, start

        try:
            tagged_rows = []
            years = []

            for year in range(start.year, end.year + 1):
                # Clip each calendar year to the requested window
                window_start = max(start, datetime(year, 1, 1))
                window_end = min(end, datetime(year, 12, 31))

                rows = _fetch_sales(
                    mode,
                    window_start.strftime('%d-%m-%Y'),
                    window_end.strftime('%d-%m-%Y'),
                )

                years.append(str(year))
                for row in rows:
                    tagged_rows.append({**row, 'year': str(year)})

            return jsonify({
                'status': 'success',
                'report_data': tagged_rows,
                'years': years,
                'count': len(tagged_rows)
            })
        except Exception as e:
            return jsonify({
                'status': 'error',
                'message': str(e),
                'report_data': []
            }), 500

    @app.route('/api/<mode>/non-billing-dealers', methods=['GET'])
    def get_non_billing_dealers(mode):
        """
        Get dealers who billed in the preceding period but not in the current one.

        Compares the requested window against the equally-long window immediately
        before it. Dealers whose sales dropped are returned worst-decline first.
        """
        if mode not in ('avante', 'iospl'):
            return jsonify([]), 404

        start_date = request.args.get('start_date', '01-01-2025')
        end_date = request.args.get('end_date', '31-12-2025')

        try:
            start = datetime.strptime(start_date, '%d-%m-%Y')
            end = datetime.strptime(end_date, '%d-%m-%Y')
        except ValueError:
            return jsonify([]), 400

        # Preceding window of the same length, ending the day before this one starts
        span = end - start
        prev_end = start - timedelta(days=1)
        prev_start = prev_end - span

        try:
            current_rows = _fetch_sales(mode, start_date, end_date)
            previous_rows = _fetch_sales(
                mode,
                prev_start.strftime('%d-%m-%Y'),
                prev_end.strftime('%d-%m-%Y'),
            )
        except Exception:
            return jsonify([]), 500

        def totals_by_dealer(rows):
            totals = {}
            for row in rows:
                name = row.get('comp_nm')
                if not name:
                    continue
                entry = totals.setdefault(name, {
                    'sales': 0.0,
                    'city': row.get('city', '').strip(),
                    'state': row.get('state', ''),
                })
                try:
                    entry['sales'] += float(row.get('SV') or 0)
                except (TypeError, ValueError):
                    pass
            return totals

        current = totals_by_dealer(current_rows)
        previous = totals_by_dealer(previous_rows)

        declining = {}
        for name, prev in previous.items():
            prev_sales = prev['sales']
            if prev_sales <= 0:
                continue

            curr_sales = current.get(name, {}).get('sales', 0.0)
            if curr_sales >= prev_sales:
                continue

            declining[name] = {
                'dealer_name': name,
                'city': prev['city'],
                'state': prev['state'],
                'previous_period_sales': round(prev_sales, 2),
                'current_period_sales': round(curr_sales, 2),
                'decline_percentage': round((prev_sales - curr_sales) / prev_sales * 100, 2),
            }

        last_billed = _last_billing_months(mode, end, declining.keys())
        for name, entry in declining.items():
            billed_on = last_billed.get(name)
            if billed_on:
                entry['last_billing_date'] = billed_on.strftime('%d-%m-%Y')
                entry['days_since_last_billing'] = max((end - billed_on).days, 0)

        dealers = sorted(
            declining.values(),
            key=lambda d: d['decline_percentage'],
            reverse=True,
        )
        return jsonify(dealers)

    @app.route('/api/login', methods=['POST'])
    def login():
        """Handle login requests"""
        data = request.get_json()
        username = data.get('username', '')
        password = data.get('password', '')
        
        # Simple authentication (you can make this more sophisticated)
        if username == "u2vp8kb" and password == "asdftuy#$%78@!":
            return jsonify({
                'status': 'success',
                'message': 'Login successful',
                'token': 'auth-token-' + username,
                'username': username
            })
        else:
            return jsonify({
                'status': 'error',
                'message': 'Invalid credentials'
            }), 401


# Setup API endpoints
setup_api_endpoints(app)

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    print(f"🚀 Starting Flask app on http://localhost:{port}")
    app.run(debug=True, port=port, host='0.0.0.0')